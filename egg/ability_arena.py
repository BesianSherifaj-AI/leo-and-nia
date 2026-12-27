"""Contextual sports controls. Refusing, waiting and leaving are always valid."""
SUMMARY = 'arena command: invite NAME GAME [rounds seconds], accept, refuse, quit, status. Sports, games, league. Go to arena to play. Silence and doing nothing are fine.'
GAMES = 'boxing wrestling fencing duel basketball football tennis archery race obstacles chess draughts tag hide quiz dance robots cars'
COMMON = ('Use step {"do":"arena","command":"..."} with accept or refuse if invited. '
          'Go to arena and choose ready separately with free hands. Both must be ready. '
          'timeout pauses, both resume. quit ends your participation now. Silence is fine. '
          'Afterward a handshake is optional through greet. league GAME, join, fixture NAME, leave, endleague. ')
PLAN = ('plan STANCE METRES GUARD BPM MOVES [if CONDITION MOVE]. '
        'orthodox or southpaw, 0.6–3 m, high/body/open, 40–150 bpm, 1–8 moves separated by commas without spaces. '
        'Choose hold, rest, feint, left, right, back, duck or your sport moves. One condition open/near/tired/attack can replace one move. '
        'Only your written plan runs, once. stop cancels it. ')
FLIGHT = ('First player stands west of centre, second east, at least .55 m off-centre. '
          'shoot SPEED ELEVATION AZIMUTH with 1–18 m/s, -30..85 degrees up, -80..80 toward +Z from attack direction. '
          'Alternate shots or pass. Targets at ±3.45 m along X. ')
HELP = {
    'boxing': PLAN + 'Padded jab, cross, hook. Torso touches score. Gloves and headgear protect.',
    'wrestling': PLAN + 'push to move the other over the boundary.',
    'fencing': PLAN + 'Foam thrust or sweep to the torso.',
    'duel': PLAN + FLIGHT + 'Aim a foam ball at the other before the first bounce.',
    'basketball': FLIGHT + 'Score down through a rim at 2.45 m.',
    'football': FLIGHT + 'Get the ball between the posts below 1.35 m.',
    'archery': FLIGHT + 'Suction tip, target centre 1.45 m high.',
    'tennis': FLIGHT + 'Clear the .8 m net. Arm a single return with return SPEED ELEVATION AZIMUTH.',
    'chess': 'At the mat table, move e2e4 or move e7e8q. White first. Castling uses the king move.',
    'draughts': 'At the mat table, move c3d4. Captures compulsory. Continue a multiple jump one hop at a time.',
    'tag': 'First player starts it. Touch torso with a palm then tag. Two seconds safe.',
    'hide': 'First player seeks. After ten seconds use found while you can really see them.',
    'quiz': 'ask QUESTION|ANSWER. The other can answer WORDS. Exact match ignoring case and extra spaces.',
    'dance': 'Use real body movements. After seeing the other dance you can vote NAME once.',
    'race': 'Run on foot through north, east, south, west checkpoints 3.4 m from the mat centre in order.',
    'obstacles': 'Build blocks first. Before ready set course X,Y,Z X,Y,Z ... with 2–12 solid grid cells. Step on their tops in order.',
    'robots': 'Before ready put your own full-size machine on mat and register robot ID. Operate it yourself. Ring out wins.',
    'cars': 'Be the driver at the ring before ready. Drive a full clockwise ring lap, all 32 gates in order.',
}


def menu(c):
    game = c.get("arena") or {}
    if not game:
        return ""
    if game.get("phase") in ("ended", "closed"):
        return "\n" + str(game.get("text", ""))[:360]
    return "\n" + COMMON + HELP.get(game.get('game'), GAMES) + "\n" + str(game.get("text", ""))[:820]


def help_text():
    return "Games: " + GAMES + ". Use invite NAME GAME. Refusing or silence is fine. " + COMMON


def answer(add):
    add("arena", command={"type": "string", "minLength": 1, "maxLength": 220})
