"""Pinned public files for the microphone models. See docs/MICROPHONE-MODELS.md."""

MODELS = {
    'omni': (
        'csukuangfj/sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12',
        '6abf1ece20cd2308bdb7d13cd78ec1c44fa4c094', 'Apache-2.0', (
            ('LICENSE', 581, 'a70a523bafbb595c2844104feb313d204904dac91c3d186c05f22a10a71c7a94'),
            ('model.int8.onnx', 365352120, 'e7c4e54ee4c4c47829cc6667d5d00ed8ea7bef1dcfeef0fce766f77752a2726c'),
            ('tokens.txt', 86423, 'a7a044c52cb29cbe8b0dc1953e92cefd4ca16b0ed968177b6beab21f9a7d0b31'),
        ),
    ),
    'rapsod': (
        'alitinart/rapsod-small',
        '53a257f9fd734c1b4220aefb960e115c4146e23b', 'Apache-2.0', (
            ('LICENSE', 11357, 'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4'),
            ('config.json', 1302, '9f8b0e02d920b2035fcc36f29c1f2fcc7367c8b1e8a180a1fcea44932e411214'),
            ('generation_config.json', 4865, 'd675f8b8721645acf7f1b5d4649aa638c4f2421705f7d468a809995edb6ac066'),
            ('model.safetensors', 966995080, 'f6f33f4cbff760b44f5f576e21b3fbb84748da0fdae3d0d2ff75a38563f3cb36'),
            ('preprocessor_config.json', 329, '3e4dc53c73e7e3954fc4435034f5027733c61d7c123b38bbd1461598fd8503ef'),
            ('processor_config.json', 426, '0ddb6d4341f4f0f0373c0243b9a8a60f914e90ea2794f5833e4a2c389f54e69f'),
            ('tokenizer.json', 3931230, '951023807cdcff8ee3a747b26e810e64cb012ee523d82c1c50f11f0ba1d8652c'),
            ('tokenizer_config.json', 2254, '4ec992434774c0aed086156d080d6d3a036fa4d5f5efe7ab2b18617bde0bdd42'),
        ),
    ),
    'small': (
        'Systran/faster-whisper-small',
        '536b0662742c02347bc0e980a01041f333bce120', 'MIT', (
            ('README.md', 1998, '329373481008c7c38654aff8ecdcf0163c211557cc7ba8e2ef6f2f84b4f75ec8'),
            ('config.json', 2370, 'b55496ac7940a7ae47d2c01eab40edfd8701feec1229d9cce3b40014383fb828'),
            ('model.bin', 483546902, '3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671'),
            ('tokenizer.json', 2203239, 'fb7b63191e9bb045082c79fd742a3106a12c99513ab30df4a0d47fa6cb6fd0ab'),
            ('vocabulary.txt', 459861, '34ce3fe1c5041027b3f8d42912270993f986dbc4bb34cf27f951e34a1e453913'),
        ),
    ),
    'turbo': (
        'Zoont/faster-whisper-large-v3-turbo-int8-ct2',
        '846f74797293e5f605d509a6ab5395a1f2f2874e', 'MIT', (
            ('README.md', 1453, '0f2eb247fc3bb9fc0a37127ea48fd404da5462996f761e0c4394f1f429569d59'),
            ('config.json', 2487, '27ec8ecb8ba05f3ac81522a7a035bd5ab19a5b567640bf68ccec90ded4fc1726'),
            ('model.bin', 814054531, '7482f978f9493b93b3d0bf68a148a1a62ca02547e8ee981358ff8ef2de8a9418'),
            ('preprocessor_config.json', 340, '7ccc62c6f2765af1f3b46c00c9b5894426835a05021c8b9c01eecb6dfb542711'),
            ('tokenizer.json', 2710337, '297b13372ac43916285644fb9687add3cc62ee2a1adb60da3dc25cc94c1871fd'),
            ('vocabulary.json', 1119981, '697ee5a65726e46b4d294d1a243d98e1878f5d81caba17891b1c5ebab7a912a9'),
        ),
    ),
    'rumble': (
        'Reson8/Rumble-2-Flash',
        '95bd5f9133a2398e5e48a98c089fe48e122bde97', 'Apache-2.0', (
            ('LICENSE', 11358, 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30'),
            ('added_tokens.json', 1639, 'ca825ba68681938616256c9a740b1bf1a5c226b64f0c65fb1abec023eeb6145e'),
            ('chat_template.jinja', 2963, '8b8a3e50fbe1e81172210fa822efe2b3c59f9fa3f10c847d906f45201b3c1133'),
            ('chat_template.json', 3053, '00be35732ec20be75a2a4a248a9a69bd832b360d90ef54f55dda28105c6b4953'),
            ('config.json', 2710, 'd26bf65930f3a74b44a781ddb007cd206cacb080b618f9ec96ce05392cb7f166'),
            ('ctc/ctc_head.safetensors', 357476284, 'c13befc1c60a8410185a730cdccefc825df12ac8af75d4411fdff8106291ede7'),
            ('ctc/ctc_vocab.json', 686547, 'aef67986e0140f74523e0ed830d1788154540c02779a63f0ec4e6606ff7f4307'),
            ('ctc_head.py', 9957, '581c683df34c53478101a530ecf63d36d9fe658d9a47898951aefe979b48a6dd'),
            ('generation_config.json', 162, '14c323ea60f6cb2638bb5a9265aee48a12856df12bdd18a18e86c4642f05e117'),
            ('merges.txt', 1075910, 'ca57770275b525f8766ed68bf4b2d1d66b85adc41b06d8b5686cc3ca2b808aa9'),
            ('model.safetensors', 1017318776, '6dc35af40ad150e50767382a9d401eb9af9c3a1ad4e915c61fe05aecfa79a3e1'),
            ('preprocessor_config.json', 356, '68c5de218c110e61edded1fea3ecf5d6c5adf672b904db079178e08b86267542'),
            ('processor_config.json', 487, 'bc0b230081b44e629dd5b9045b78495615c1831b4b9f4cffe97bd37e82a6156a'),
            ('special_tokens_map.json', 4264, 'ced5ccb5336053ae8516dfb0dbab8498dfff73150d67d5a29f403471bba8d988'),
            ('tokenizer.json', 7422837, '60d63d6d615abcf61470a29a74b8c7434a96f87f2e97bca710cb767e076c0040'),
            ('tokenizer_config.json', 13640, 'aff598d797fad6076b5cae243cdec760d3502f20aa5754f3c7f55ae4877fc5cb'),
            ('vocab.json', 1961918, 'c5e356c0638515539c196bca5da724fcf35a91fceaf1a2204c2a7193adc21059'),
        ),
    ),
    'jehona': (
        'rleshi/jehona',
        '9ed69a709160cff5a89a47557fd7b9bb28150d9f', 'MIT and Apache-2.0 for Cohere Transcribe', (
            ('LICENSE', 1071, '4d72ecce70ade97acbe9c85d78206ff3c08434515a79b9f061d97bd0fc605e28'),
            ('LICENSE-cohere-transcribe', 11357, 'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4'),
            ('alignment_tokenizer/tokenizer.json', 1639617, 'f8cc0473d6eddf38289a2084c3a12bbf211911ff95819fe5f3ee43c113bb1587'),
            ('alignment_tokenizer/tokenizer_config.json', 318, '9d00b38e59f3457d99bbf682591f4a018260c3a3747131c5873bb36b80674fdd'),
            ('chat_template.jinja', 1927, 'b845f731fb3525e1a02fc61ac188b0550e65b7b447515b1da56b45d3744a20e8'),
            ('config.json', 2395, '5e104ab25a94dfe7845ba8d1dd3522ac5be421fa425ac789a880f433bcc07266'),
            ('generation_config.json', 255, 'af506d4fd08c002b2368d27d7a177784ad4886d70b4b6e05b5fc9a07c4746517'),
            ('model.safetensors', 4294763366, '1c49a777d15d2b16998daaf22f7e28c0f71b8eaf3924f69a24e58ee46dad40d3'),
            ('processor_config.json', 656, '74c4f813aa697328c2ae75c1a999c105f5e7741d103f067e98b3ee10fbdb1220'),
            ('tokenizer.json', 1816684, 'e1d0e811976d86979b8d4320d26b52c626b45588b1d9bb39846613bdb054fee5'),
            ('tokenizer_config.json', 4332, '91fe68a91f09f3824a82c1d51612c8443e6085230a19d38d2327f62c609693e3'),
        ),
    ),
}
