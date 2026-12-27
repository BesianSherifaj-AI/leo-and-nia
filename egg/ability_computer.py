"""Computer controls live only in the at-desk prompt."""
MENU = "Computer · open app with name and optional program action. Files, text, tables, code, maker tools, media and messages. Leave or stay silent."
APPS = ("home files settings text table code terminal calculator calendar notes paint pictures music model "
        "workshop blocks messages camera sky map wiki diary database maker games slides monitor printer").split()
HELP = {
    "home": "search words, minimize, close, maximize, restore, shutdown, power on. A leading / calls a desktop action in any window.",
    "settings": "theme Forest/Ocean/Dusk, side Overview/Notes/Alerts, quiet on/off, pin app, shutdown.",
    "files": "mkdir name, cd folder, up, cd /, search words, open name, move old | new, share file | Name, copy file, paste name. Python files use do open a file.",
    "text": "write text, append text, line 2 new text, save name, open name, new, copy, paste. Use # for headings, > for quotes, - for lists.",
    "table": "A1 12 or B2 =SUM(A1:A5). A1–H50. Arithmetic, AVG MIN MAX. focus B2, save name, open name.",
    "calculator": "A numerical expression, a graph such as sin(x), or a conversion such as 5 km to m.",
    "notes": "Give the note as program. /copy, /paste, /save name, /open name.",
    "calendar": "15m reminder text, 2h reminder text, 14:30 reminder text, cancel 1. Relative times use simulation seconds.",
    "terminal": "help, ls, cat name, files, pwd, time, radio, machines, whoami, echo text, clear, open app or run filename. Egg only.",
    "wiki": "read pond, write article with [[links]] and ![picture name], save name, read name.",
    "diary": "entry text adds a dated entry. page 1, copy, save name.",
    "database": "write Name | Amount, add oak | 6, find oak, sort Amount, save name.",
    "maker": "write a rectangular maze up to 22 by 12. Use # walls . floor S start G goal. save name, play and use arrow keys.",
    "slides": "write a title and lines. Separate slides with a line of ---. save name, present on board with present, next, back, stop.",
    "map": "find pond, find field or find a person. Positions are east, south in metres.",
    "messages": "send Name text. The local inbox refreshes while this window is open.",
    "model": "Your own 3D objects. Use the model steps such as model build here, not open app with program.",
    "paint": "Open the painting and use the drawing tools.",
    "monitor": "Check machine signals, radio channels or estimated computer power.",
    "music": "Open the score and use the music tools.",
    "pictures": "show picture title from Camera or the public gallery.",
    "code": ("For the visible editor use step, write source, save name, install name, launch name, update name, share name | Person, accept name. "
             "Python pc.window(title,w,h), pc.button(x,y,w,h,label) in frame(dt), pc.text(x,y,text), pc.tone(hz,seconds), "
             "pc.files(), pc.read(path), pc.write(path,text), pc.block(x,y,z), pc.machines(), pc.signal(id,part,port), "
             "pc.control(id,part,value), pc.radio(channel[,value]), pc.inbox(), pc.message(name,text). Device permissions apply."),
}

def app_name(one):
    return one(APPS)

def guide(app):
    return MENU + "\n" + HELP.get(app, "")
