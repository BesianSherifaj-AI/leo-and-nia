"""Final smile and laugh sculpts in the fitted portrait frame."""
import numpy as np
from paint import bell, fade


def joy(who, head):
    """Adjust only the four voluntary targets, before sampling hair roots."""
    x, y, z = (head['p'] * 1000 - [0, 1600, 0]).T
    shapes = head['d']
    leo = who == 'leo'
    a = abs(x)
    front = fade(z, 100, 124)
    # Keep the wet rims free for the lid contact pass. The renderer already
    # lifts the outer cheek, so carry fullness up toward the infraorbital pad.
    pad = bell(a-29, 14)*bell(y+21, 12)*fade(y, -8, -16)
    outer = bell(a-41, 15)*bell(y+34, 15)*fade(y, -9, -18)
    brow = bell(a-19, 19)*bell(y-(13 if leo else 15), 11)*fade(y, 7, 12)
    # Centre on the fitted wet line. The greatest opposing excursions near
    # the midline are the two lip margins, even after a portrait refit.
    lift = 1000*(shapes['mouthLaughLeft'][:, 1]+shapes['mouthLaughRight'][:, 1])
    mid = np.flatnonzero((a < 5) & (z > 120) & (abs(y+65) < 12))
    wet = .5*(y[mid[lift[mid].argmin()]] + y[mid[lift[mid].argmax()]])
    mouth = bell(y-wet, 13)*fade(y, -95, -79)*fade(y, -32, -48)
    corner = mouth*bell(a-(28 if leo else 26), 13)*fade(a, 6, 23)
    # Paint the roll in the open pose so both sides of a folded corner
    # see a continuous field. A closed smile moves both margins together.
    lower = fade(y+lift-wet, 8, 1)
    canine = bell(a-17, 9)
    centre = bell(a, 13)
    for side, sign in [('Left', 1), ('Right', -1)]:
        own = front*fade(sign*x, -8, 8)*.001
        lead = sign*(.32 if leo else -.29)
        for key, laugh in [('mouthSmile', False), ('mouthLaugh', True)]:
            d = shapes[key+side]
            # Spread less laterally at the commissure. Its pull turns back
            # around the cheek, with a small side-to-side difference in rise.
            dx = -(2.65 if laugh else .68)*corner - .28*pad
            dy = ((.95 if laugh else 1.52)+lead)*corner
            dz = -(1.13 if laugh else .87)*corner
            if laugh:
                # Narrow the dark wedge beside the canines. Round the upper
                # edge and keep the lower roll over the mandibular incisors.
                dy += mouth*(lower*(1.83*canine+.85*centre)
                             + (1-lower)*(.39*bell(a-6, 6)-.87*canine))
            dy += (.98 if leo else .81)*brow + .79*pad - .63*outer
            dz += .91*pad - .56*outer
            d[:, 0] += sign*own*dx
            d[:, 1] += own*dy
            d[:, 2] += own*dz
