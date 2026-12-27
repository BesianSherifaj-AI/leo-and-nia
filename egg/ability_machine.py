"""Workshop vocabulary. A design sheet goes through the existing revision check."""

MENU = "Computer workshop: design machines, snap shafts, wire sensors, run a test stand, program chips and inspect live measurements."
GROUPS = {
    "Support": "frame custom bearing axle wheel tyre hinge spring damper slide",
    "Power": "battery solar generator windWheel waterWheel fuse voltmeter",
    "Wiring": "lead plug breadboard usbPlug usbSocket usbStick usbCable",
    "Controls": "button switch lever slider dimmer relay joystick remote",
    "Logic": "chip clock counter memory gps transmitter receiver antenna",
    "Vision and sound": "screen pixels segments buzzer speaker microphone camera",
    "Lights": "lamp bulb strip spot laser signal neon",
    "Sense": "light distance touch tilt weight temperature water movement colour",
    "Drive": "motor smallMotor geared servo stepper gear belt chain pulley",
    "Fluid": "tank pump pipe valve tap sprinkler airPiston waterPiston electricPiston",
    "Work": "winch hook conveyor arm gripper printerHead hopper drill saw",
    "Thermal": "heater fan cooler magnet",
    "Air and water": "propeller rotor float keel wing parachute balloon",
}
HELP = """connect A to B chooses power pair, signal, hose or shaft by socket. Or connect A.PIN to B.PIN.
preview A.shaft B.a shows the fit. snap A.shaft B.a aligns and couples. Gear, belt, pulley and chain input a, output b. Set ratio, pitch (+1 or -1), fill (0..1), open (0..1), channel or rangeM with set ID KEY NUMBER. Fluid outlet to inlet.
copy ID NEW DX DY DZ | mirror ID NEW x | scale ID_OR_all FACTOR | finish ID MATERIAL | insert LIBRARY_ID PREFIX X Y Z SCALE. Use add ID custom ref SAVED_SOLID.
stand [CONTROL VALUE ...] runs a private 1 s electrical and flow test. Inspect a built device for real motion and chip results.
Chip tick: value("ID","field") reads the last sample. write("out",v) drives a connected input. transmit(text) to transmitter.in, message() from receiver.out to in, pixels(64_bit_string) to pixels.in. List a kind to see its sockets."""
SETTINGS = "channel grip kg ratio fill open pitch limitA period rangeM loadKg strokeM".split()


def help_for(kind):
    if kind != "assembly":
        return ""
    return HELP + "\n" + "\n".join(f"{group} · {parts}" for group, parts in GROUPS.items())


def answer(text):
    if not isinstance(text, str) or not text.strip() or len(text) > 6000:
        raise ValueError("Give one sheet of 1 to 6000 characters.")
    return {"sheet": text}
