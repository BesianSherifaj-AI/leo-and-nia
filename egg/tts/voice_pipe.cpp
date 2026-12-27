// Private transport for the same GGML prompt, sampler and codec as zonos3-cli.
// One JSON line in, length-prefixed 44.1 kHz mono floats out. EOF closes the worker.
#include "zonos3.h"
#include "zonos3-text.h"
#include "zonos3-steer.h"
#include "model-paths.h"
#include "ggml-cpu.h"
#include "zac.h"
#include "json.hpp"
#include <iostream>
#include <fcntl.h>
#include <io.h>

using json = nlohmann::json;
using Doses = std::map<std::string, double>;

static bool send(const std::vector<float> &audio, bool more) {
    uint32_t head = (uint32_t)audio.size() | (more ? 0x80000000u : 0);
    return fwrite(&head, sizeof(head), 1, stdout) == 1 &&
           fwrite(audio.data(), sizeof(float), audio.size(), stdout) == audio.size() && !fflush(stdout);
}

static bool speak(zonos3_model &model, zac_model &decoder, const zonos3_steer_bundle &bundle,
                  const json &job, std::vector<float> &audio) {
    const std::string text = job.at("text");
    const std::string who = job.at("who");
    if (text.empty() || text.size() > 4096 || (who != "Leo" && who != "Nia")) return false;
    std::vector<float> speaker;
    std::string error;
    if (!mp_load_speaker_embedding(who + ".npy", speaker, error) || speaker.size() != model.hp.speaker_dim)
        return false;
    zonos3_steering steering;
    auto controls = job.at("controls").get<Doses>();
    if (!zonos3_steer_resolve(bundle, controls, {}, (int)utf8_length(text), 1,
                               &speaker, steering, error)) return false;
    zonos3_prompt_options options;
    options.speaker_embedding = speaker.data();
    zonos3_prompt prompt;
    if (!zonos3_build_prompt(model, text, options, prompt)) return false;
    zonos3_sampling sampling;
    sampling.seed = 1;
    // The lower English temperature reduced extra words on the held-out voice clips.
    if (job.value("english", false)) sampling.temperature = .55f;
    std::vector<int32_t> generated;
    auto codes = zonos3_prefill_codes(model, prompt);
    zac_stream stream;
    bool drained = false, ok = true;
    size_t skip = prompt.prefill_frames * zac_samples_per_frame(decoder);
    auto decode = [&](int stop) {
        if (!zac_stream_decode(decoder, stream, codes.data(), (int)codes.size() / decoder.n_codebooks,
                               stop, audio)) return false;
        auto drop = std::min(skip, audio.size());
        audio.erase(audio.begin(), audio.begin() + drop);
        skip -= drop;
        return true;
    };
    // The codec delays codebook k by k rows. Never publish partial or EOS-bearing frames.
    zonos3_frame_cb on_frame;
    if (job.value("stream", false)) {
        on_frame = [&](int i, const int32_t *row, int n) {
            codes.insert(codes.end(), row, row + n);
            if (std::find(row, row + n, (int32_t)model.hp.eoa_id) != row + n) drained = true;
            int ready = prompt.prefill_frames + i + 1 - (n - 1);
            int want = stream.n_done ? 15 : prompt.prefill_frames + 8;
            if (!drained && ready - stream.n_done >= want) {
                ok = decode(ready) && send(audio, true);
                audio.clear();
            }
            return ok;
        };
    }
    int eos = -1;
    const int max_rows = std::min(360, 90 + 5 * (int)utf8_length(text));
    const int rows = zonos3_generate(model, prompt, max_rows, sampling, 1, generated, eos,
                                     true, nullptr, on_frame, &steering);
    if (!ok || rows <= 0 || eos <= prompt.prefill_frames) return false;
    if (!on_frame) codes.insert(codes.end(), generated.begin(), generated.end());
    return decode(std::min(eos, rows + prompt.prefill_frames - decoder.n_codebooks + 1)) &&
           zac_stream_flush(decoder, stream, audio) && !audio.empty();
}

int main() {
    _setmode(_fileno(stdout), _O_BINARY);
    zonos3_model model;
    zac_model decoder;
    zonos3_steer_bundle bundle;
    std::string error;
    if (!zonos3_model_load(model, "gguf/backbone-ptq.gguf", false) ||
        !zac_load(decoder, "gguf/zac-keep2.gguf", false) ||
        !zonos3_steer_load(bundle, "gguf/steer.gguf", model, error)) return 1;
    std::string line;
    while (std::getline(std::cin, line)) {
        // Share six computation threads between the sequential graphs. None spin between jobs.
        auto params = ggml_threadpool_params_default(6);
        auto pool = ggml_threadpool_new(&params);
        if (!pool) return 2;
        for (auto backend : {model.backend, decoder.backend}) {
            ggml_backend_cpu_set_n_threads(backend, 6);
            ggml_backend_cpu_set_threadpool(backend, pool);
        }
        std::vector<float> audio;
        bool success = false;
        try {
            success = line.size() <= 8192 && speak(model, decoder, bundle, json::parse(line), audio);
        } catch (const std::exception &) {}
        ggml_backend_cpu_set_threadpool(model.backend, nullptr);
        ggml_backend_cpu_set_threadpool(decoder.backend, nullptr);
        ggml_threadpool_free(pool);
        if (!success) audio.clear();
        if (!send(audio, false)) break;
    }
    zac_free(decoder);
    zonos3_model_free(model);
}
