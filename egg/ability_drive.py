"""Driving uses the ordinary body queue and returns its measured outcome."""
SUMMARY = "Ride as driver or passenger, choose a destination and pace, stop or park. Garage and road tools place vehicles and routes outdoors."
HELP = """At a vehicle, ride takes the wheel. Passenger takes the other seat. Drive to a named place at your chosen km/h, careful or fast. Start a ring or circuit lap while on its road. Use turn with signed degrees (right positive), follow for seconds, stop, park, honk, lights, left, right, cancel, wipers, boot or repair. Stop before getting off. Braking for a person or animal is automatic. Roads use [x,z] pairs in metres. Place a boat on the pond near shore. You may wait or do nothing."""
KINDS = ["electric", "offroad", "pickup", "sports", "van", "kart", "bicycle", "scooter", "boat", "tractor"]


def menu(context):
    # The one-line summary stands in the shared list of abilities. The full text appears at a vehicle.
    return "\n" + HELP if context.get("atVehicle") or context.get("riding") else ""


def answer(c, add, one, number, some, rides, destinations):
    if c.get("riding"):
        if destinations:
            add("drive", to=one(destinations), kmh=number(1, 90), style=one(["careful", "fast"]))
            add("drive", command=one(["follow"]), seconds=number(1, 120), to=one(destinations), kmh=number(1, 60))
        add("drive", x=number(-60, 60), z=number(-60, 60), kmh=number(1, 90), style=one(["careful", "fast"]))
        add("drive", command=one(["ring", "circuit"]), kmh=number(1, 50))
        add("drive", command=one(["turn"]), degrees=number(-360, 360), kmh=number(1, 15))
        add("drive", command=one(["stop", "park", "honk", "lights", "left", "right", "cancel", "wipers", "boot", "repair"]))
        # The final variant supplies the destination list to reference validation.
        add("drive", to=one(destinations))
    else:
        if rides:
            add("passenger", what=one(rides))
        add("garage", kind=one(["custom"]), body={"type": "string", "maxLength": 48}, assembly={"type": "string", "maxLength": 48},
            bodyKg=number(1, 20000), x=number(-60, 60), z=number(-60, 60))
        add("garage", kind=one(KINDS), x=number(-60, 60), z=number(-60, 60))
        add("road", kind=one(["street", "path", "parking", "crossing", "lamp", "sign", "ring", "circuit"]),
            points=some(some(number(-60, 60), 2, 2), 1, 24))
