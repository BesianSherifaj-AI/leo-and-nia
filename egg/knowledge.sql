-- What a resident needs to know to work a machine or to use something else in the Egg. The engine decides what happens; these rows only
-- say how to ask it. tests/knowledge.test.mjs runs every example against the real rules.
--
-- To teach another machine: add rows to machine, alias, operation, argument, uses and fault, let agent.js
-- report it in stations and let its engine file carry out the operations. No Python changes are needed.
-- What is not worked through the step operate is a topic. alias, fault, prerequisite and procedure
-- serve both and name the id of a machine or a topic. test_knowledge.py finds rows without an owner.

create table machine (
  id text primary key,
  place text not null,             -- the name the engine walks to
  purpose text not null,           -- one line for a model with little room
  basics text not null             -- what somebody who knows the machine would say first
);

create table topic (
  id text primary key,
  kind text not null check (kind in ('machine', 'tool', 'chip', 'command', 'activity', 'physics', 'communication')),
  purpose text not null,
  basics text not null,
  example text not null check (json_valid(example)),
  activity text                    -- must be on offer before this is worth telling, or null
);

create table alias (
  word text primary key,           -- lower case
  machine text not null,           -- a machine or a topic
  names integer not null check (names in (0, 1))   -- 1 names the machine, 0 only mentions its work
);

create table operation (
  machine text not null references machine,
  op text not null,
  position integer not null,
  does text not null,
  example text not null check (json_valid(example)),
  primary key (machine, op)
);

create table argument (
  machine text not null references machine,
  name text not null,
  type text not null check (type in ('text', 'integer', 'number', 'choice')),
  low real,                        -- smallest value
  high real,                       -- largest value, or the longest text
  choices text check (choices is null or json_valid(choices)),
  primary key (machine, name)
);

create table uses (                -- which arguments an operation takes
  machine text not null,
  op text not null,
  argument text not null,
  required integer not null check (required in (0, 1)),
  primary key (machine, op, argument),
  foreign key (machine, op) references operation (machine, op),
  foreign key (machine, argument) references argument (machine, name)
);

create table fault (               -- what to do after the engine refused
  machine text not null,           -- a machine or a topic
  says text not null,              -- part of the engine's own sentence
  remedy text not null,
  primary key (machine, says)
);

create table prerequisite (
  subject text not null,
  position integer not null,
  needs text not null,
  get text not null,               -- the step or line that gets it
  says text,                       -- part of the refusal when it is missing, or null
  primary key (subject, position)
);

create table procedure (
  subject text not null,
  position integer not null,
  step text not null,
  feedback text not null,          -- part of the engine's sentence when it worked
  says text,                       -- part of the refusal when this step was left out, or null
  primary key (subject, position)
);

-- A topic without rows here may be told anywhere. One with rows is told only in the scenes it names, and position
-- is the step of its procedure that comes first there. foot also serves beside a vehicle when parked has no row.
-- controls stands for any place where a machine input is listed, tools for any where bench pieces lie. Which vehicle, seat or input it is comes from the turn (knowledge.first_step).
create table scene (
  subject text not null,
  place text not null check (place in ('foot', 'parked', 'aboard', 'controls', 'tools')),
  position integer not null,
  primary key (subject, place),
  foreign key (subject, position) references procedure (subject, position)
);

-- ---------- The printer ----------
insert into machine values ('printer', 'fabricator',
  'Prints blocks, parts, drawings, gadgets and saved solids. The print lies on its tray until taken.',
  'It prints by itself while you do something else. One finished print lies on the tray and the next job waits until it is taken. '
  || 'Taking anything needs one free hand; blocks then go into your bag. A plain block costs 4 units, a working part 7. The spools hold 240 units.');

insert into alias values
  ('printer', 'printer', 1), ('3d printer', 'printer', 1), ('fabricator', 'printer', 1),
  ('print', 'printer', 0), ('prints', 'printer', 0), ('printed', 'printer', 0), ('printing', 'printer', 0),
  ('drucker', 'printer', 1), ('drucke', 'printer', 0), ('drucken', 'printer', 0),
  ('printeri', 'printer', 1), ('printo', 'printer', 0);

insert into operation values
  ('printer', 'print', 1,
   'Queues one job. name is a block (oak plank, brick, lamp), a basic shape (box, ball, gear), or the name or library ID of a finished drawing, gadget, building or saved solid. '
   || 'count is for blocks only. size is the longest side in metres, 0.08 to 0.62, never for blocks. '
   || 'kind settles a name that fits several things. A saved solid over 0.4 m is built outside and needs x and z on open land.',
   '{"do":"operate","what":"printer","op":"print","name":"oak plank","count":4}'),
  ('printer', 'take', 2,
   'Takes the finished print from the tray.',
   '{"do":"operate","what":"printer","op":"take"}'),
  ('printer', 'status', 3,
   'Reads spools, tray, queue and seconds left.',
   '{"do":"operate","what":"printer","op":"status"}'),
  ('printer', 'refill', 4,
   'Fills the spools from the reserve. With name and count it loads plain blocks from your bag instead.',
   '{"do":"operate","what":"printer","op":"refill"}'),
  ('printer', 'pause', 5, 'Holds your own waiting job.', '{"do":"operate","what":"printer","op":"pause","id":1}'),
  ('printer', 'resume', 6, 'Lets it go on.', '{"do":"operate","what":"printer","op":"resume","id":1}'),
  ('printer', 'cancel', 7, 'Removes your own waiting job and frees its unused units.',
   '{"do":"operate","what":"printer","op":"cancel","id":1}');

insert into argument values
  ('printer', 'name', 'text', 1, 96, null),
  ('printer', 'count', 'integer', 1, 64, null),
  ('printer', 'size', 'number', 0.005, 24, null),
  ('printer', 'kind', 'choice', null, null, '["block","part","drawing","gadget","solid","assembly","build"]'),
  ('printer', 'x', 'number', -80, 80, null),
  ('printer', 'z', 'number', -80, 80, null),
  ('printer', 'id', 'integer', 1, 1000000, null);

insert into uses values
  ('printer', 'print', 'name', 1), ('printer', 'print', 'count', 0), ('printer', 'print', 'size', 0),
  ('printer', 'print', 'kind', 0), ('printer', 'print', 'x', 0), ('printer', 'print', 'z', 0),
  ('printer', 'take', 'id', 0),
  ('printer', 'refill', 'name', 0), ('printer', 'refill', 'count', 0),
  ('printer', 'pause', 'id', 1), ('printer', 'resume', 'id', 1), ('printer', 'cancel', 'id', 1);

insert into fault values
  ('printer', 'free of 240', 'Use op refill, print fewer, or wait for the queue.'),
  ('printer', 'for the flight', 'The reserve is too low for a print that large. Choose a smaller size.'),
  ('printer', 'Both hands are full', 'Put something down first, then op take.'),
  ('printer', 'I need a free hand', 'Put something down first, then op take.'),
  ('printer', 'It is not on the tray', 'Nothing is ready under that number. op status shows the seconds left. Wait, then op take.'),
  ('printer', 'choose between versions', 'Put the library ID in name.'),
  ('printer', 'Give a block, part, finished build', 'Nothing has that name. A new block is designed first in outside build, a new solid at the computer in app model.'),
  ('printer', 'Only blocks print in batches', 'Leave out count and queue one job for each.'),
  ('printer', 'stack model prints', 'Leave out count and queue one job for each.'),
  ('printer', 'resize a working grid block', 'Leave out size. A block is always 0.5 m.'),
  ('printer', 'fit that size', 'Choose a size from 0.08 to 0.62.'),
  ('printer', 'fly without a site', 'Add x and z on open land outside, or choose a size up to 0.4.'),
  ('printer', 'more than 12 jobs', 'Take the finished print and let the queue run.'),
  ('printer', 'another author', 'You can only change your own jobs.'),
  ('printer', 'refill full spools', 'The spools are full. You can print now.'),
  ('printer', 'refill without stock', 'The reserve is empty. Give name and count of plain blocks from your bag.'),
  ('printer', 'load that stock', 'Only plain blocks that are in your bag can be loaded.');

insert into procedure values
  ('printer', 1, '{"do":"operate","what":"printer","op":"print","name":"oak plank","count":4}', 'Queued #', null),
  ('printer', 2, '{"do":"wait","seconds":16}', 'waited 16 seconds', null),
  ('printer', 3, '{"do":"operate","what":"printer","op":"take"}', 'Took 4 ', null);

insert into prerequisite values
  ('printer', 1, 'Enough free units on the spools.', '{"do":"operate","what":"printer","op":"refill"}', null),
  ('printer', 2, 'A free hand to take the print.', '{"do":"put on","where":"floor"}', null);

-- ---------- The workshop: an activity at the computer with its own sheet language ----------
insert into topic values ('workshop', 'activity',
  'The machine editor at the computer. It designs working machines from parts, checks them and has them made.',
  'One sheet holds commands with ; between them. Every part that needs current is on the power line of a battery, and a control is wired to what it steers. '
  || 'The order is new, parts, connections, test, save, build. The size follows the name: hand 0.34 m, table 0.62 m, big 1.5 m, ride 2.4 m. '
  || 'A table machine is made at the printer and comes into your hand.',
  '{"sheet":"new assembly lamp; add b battery; add sw switch on b top; add lp lamp on b right; power b sw lp; wire sw.out lp.in; test; save; build"}',
  'computer');

insert into alias values
  ('workshop', 'workshop', 1), ('machine workshop', 'workshop', 1), ('machine editor', 'workshop', 1),
  ('workbench', 'workshop', 1), ('werkstatt', 'workshop', 1),
  ('machine', 'workshop', 0), ('maschine', 'workshop', 0), ('battery', 'workshop', 0), ('motor', 'workshop', 0),
  ('assembly', 'workshop', 0);

insert into prerequisite values
  ('workshop', 1, 'You are at a computer.', '{"do":"start","activity":"computer","idea":"workshop"}', 'The workbench is at the computer'),
  ('workshop', 2, 'A battery feeds every part that needs current.', '{"sheet":"power b sw lp"}', null),
  ('workshop', 3, 'For the sizes hand and table the printer has an empty tray and queue.',
   '{"do":"operate","what":"printer","op":"take"}', 'The printer is occupied');

insert into procedure values
  ('workshop', 1, '{"sheet":"new assembly lamp"}', '0 parts, 0 links', 'Choose new or open a saved object first'),
  ('workshop', 2, '{"sheet":"add b battery; add sw switch on b top; add lp lamp on b right; power b sw lp; wire sw.out lp.in"}',
   '3 parts, 7 links', 'The assembly has no parts'),
  ('workshop', 3, '{"sheet":"test"}', 'Checked 7 links', null),
  ('workshop', 4, '{"sheet":"save"}', 'Saved a1', 'Save this revision before building'),
  ('workshop', 5, '{"sheet":"build"}', 'Made “lamp”', null),
  ('workshop', 6, '{"sheet":"set sw 1"}', 'lp lamp lit', null);

insert into fault values
  ('workshop', 'Test stopped build', 'Nothing was saved or built. Send only the missing lines: {"sheet":"revise; + LINE; + LINE"}. They go before test.'),
  ('workshop', 'Signals need one output and one input', 'A wire goes from an output to an input, like wire sw.out lp.in.'),
  ('workshop', ' m exceeds ', 'Move the parts closer together, or write a larger size after the name, like new assembly lamp big.'),
  ('workshop', 'Unknown kind', 'Sheet "help" lists all kinds, "help lamp" explains one.'),
  ('workshop', 'There is no earlier sheet to revise', 'Send the whole sheet, beginning with new assembly NAME.'),
  ('workshop', 'Build an assembly', 'A saved solid is printed instead, at the printer with op print and its name.');

-- ---------- The chest and the hands ----------
insert into topic values
  ('chest', 'tool', 'Keeps blocks and things for everybody.',
   'put in chest takes what you hold if the name fits, otherwise blocks from your bag. Blocks you take out go into your bag, a thing needs a free hand. '
   || 'count 0 puts in all of them, or takes out up to 64. It holds 4000 blocks and 12 things. A bag holds 600 blocks.',
   '{"do":"put in chest","what":"oak plank","count":4}', null),
  ('hands', 'command', 'Pick up a small thing with take. You can then give it to someone or put it down.',
   'Set what to the listed name. You walk to it and use the right hand first, then the left. Each holds one thing. '
   || '“Right hand holds apple” confirms the pickup. “Already in the hand” means you have it. give and put on use the right hand first. drop empties both.',
   '{"do":"take","what":"apple"}', null);

insert into alias values
  ('chest', 'chest', 0), ('truhe', 'chest', 0), ('kiste', 'chest', 0), ('look in the chest', 'chest', 0),
  ('hand', 'hands', 0), ('hands', 'hands', 0), ('give', 'hands', 0), ('carry', 'hands', 0),
  ('take', 'hands', 0), ('pick up', 'hands', 0), ('pick it up', 'hands', 1);

insert into procedure values
  ('chest', 1, '{"do":"put in chest","what":"oak plank","count":4}', 'Put 4 oak plank into the chest', null),
  ('chest', 2, '{"do":"take from chest","what":"oak plank","count":4}', 'Took 4 oak plank out of the chest', null),
  ('hands', 1, '{"do":"take","what":"apple"}', 'Right hand holds apple', 'My hands are empty'),
  ('hands', 2, '{"do":"put on","where":"floor"}', 'Settled on floor', null);

insert into fault values
  ('chest', 'in the chest. In it:', 'Use a name from that list.'),
  ('chest', 'to put in. In my bag:', 'Use a name from your bag, or take the thing into your hand first.'),
  ('chest', 'The chest is full of things', 'Take one thing out first.'),
  ('hands', 'Both hands are occupied', 'Free one first: {"do":"put on","where":"floor"}.'),
  ('hands', 'Both hands are full', 'Free one first: {"do":"put on","where":"floor"}.'),
  ('hands', 'too big to carry', 'It stays where it is. Go to it instead.');

-- ---------- Search ----------
create virtual table search using fts5(id unindexed, words, purpose, basics, tokenize = 'porter unicode61 remove_diacritics 2');
insert into search
  select id, (select group_concat(word, ' ') from alias where machine = id), purpose, basics
  from (select id, purpose, basics from machine union all select id, purpose, basics from topic);

-- OPUS rows
-- ---------- The computer and its apps ----------
-- A step at the desk or inside an activity is the answer of that turn, without a step for the body.
insert into topic values
  ('egg computer', 'activity', 'A desk with Egg apps: programs, files, tables, sums, reminders and the workshop.',
   'Starting it walks there and sits down. Then every turn takes one command: run with program for Egg Python, or open app with name and an optional program that holds one command for that app. '
   || 'Opening an app alone changes nothing. leave ends the visit. There are two desks, one person at each.',
   '{"do":"start","activity":"computer","screen":"egg"}', 'computer'),
  ('egg python', 'tool', 'Small Python programs that run at the computer.',
   'run executes program and shows the result. Without program it runs the open one again. edit lines takes the line number in name and the new line in program, and runs nothing. '
   || 'save it keeps the program under name. build it sends a design made with place or fill to the flying printer. Up to 400 lines.',
   '{"do":"run","name":"sum","program":"print(2+3)"}', 'computer'),
  ('desk files', 'tool', 'Folders, letters and notes on your own desktop at the computer.',
   'Every line goes through open app: name is files, text or notes, program is one command. In text, write replaces the whole page and append adds a line. '
   || 'save NAME keeps it, share NAME | WHO gives a copy to somebody. In notes the program is the note itself, up to 3000 characters.',
   '{"do":"open app","name":"text","program":"write Hello"}', 'computer'),
  ('spreadsheet', 'tool', 'A table that adds up numbers, in the app table at the computer.',
   'One command fills one cell from A1 to H50. A formula begins with = and may use SUM, AVG, MIN and MAX. '
   || 'A cell that shows #FORMULA cannot be read, #CYCLE asks for itself. save NAME keeps the table.',
   '{"do":"open app","name":"table","program":"A3 =SUM(A1:A2)"}', 'computer'),
  ('calculator', 'tool', 'Sums, unit conversions and graphs at the computer.',
   'program is one expression, like 2*(3+4), a conversion, like 5 km to m, or an expression in x for a graph, like sin(x).',
   '{"do":"open app","name":"calculator","program":"2*(3+4)"}', 'computer'),
  ('calendar', 'tool', 'Reminders at the computer.',
   'program is a time and the text: 15m tea is in 15 minutes, 2h tea in two hours, 14:30 tea at that hour. cancel 1 removes the first. It holds 40.',
   '{"do":"open app","name":"calendar","program":"15m tea"}', 'computer');

insert into alias values
  ('computer', 'egg computer', 1), ('egg computer', 'egg computer', 1), ('pc', 'egg computer', 1), ('kompjuter', 'egg computer', 1),
  ('desktop', 'egg computer', 0), ('app', 'egg computer', 0), ('apps', 'egg computer', 0),
  ('egg python', 'egg python', 1), ('python', 'egg python', 0), ('program', 'egg python', 0), ('programm', 'egg python', 0), ('code', 'egg python', 0),
  ('desk files', 'desk files', 1), ('writer', 'desk files', 1), ('files', 'desk files', 0), ('file', 'desk files', 0),
  ('folder', 'desk files', 0), ('document', 'desk files', 0), ('letter', 'desk files', 0), ('ordner', 'desk files', 0), ('brief', 'desk files', 0),
  ('spreadsheet', 'spreadsheet', 1), ('tabelle', 'spreadsheet', 1), ('formula', 'spreadsheet', 0),
  ('calculator', 'calculator', 1), ('taschenrechner', 'calculator', 1), ('calculate', 'calculator', 0), ('rechnen', 'calculator', 0),
  ('calendar', 'calendar', 1), ('kalender', 'calendar', 1), ('reminder', 'calendar', 0), ('remind', 'calendar', 0);

insert into prerequisite values
  ('egg computer', 1, 'A free desk. The start walks there.', '{"do":"start","activity":"computer","screen":"egg"}', null),
  ('egg python', 1, 'You are at a computer.', '{"do":"start","activity":"computer","screen":"egg"}', null),
  ('desk files', 1, 'You are at a computer.', '{"do":"start","activity":"computer","screen":"egg"}', null),
  ('spreadsheet', 1, 'You are at a computer.', '{"do":"start","activity":"computer","screen":"egg"}', null),
  ('calculator', 1, 'You are at a computer.', '{"do":"start","activity":"computer","screen":"egg"}', null),
  ('calendar', 1, 'You are at a computer.', '{"do":"start","activity":"computer","screen":"egg"}', null);

insert into procedure values
  ('egg computer', 1, '{"do":"open app","name":"home"}', 'Opened home.', null),
  ('egg computer', 2, '{"do":"run","program":"print(2+3)"}', 'It ran.', null),
  ('egg computer', 3, '{"do":"leave"}', 'at the computer: finished', null),
  ('egg python', 1, '{"do":"run","name":"sum","program":"print(2+3)"}', 'It ran.', 'There is no program yet.'),
  ('egg python', 2, '{"do":"edit lines","name":"1","program":"print(2+4)"}', 'Edited. 1 lines. Not run since.', null),
  ('egg python', 3, '{"do":"run"}', 'It ran.', null),
  ('egg python', 4, '{"do":"save it","name":"sum"}', 'Saved sum · version 1.', null),
  ('desk files', 1, '{"do":"open app","name":"files","program":"mkdir plans"}', 'Created plans.', null),
  ('desk files', 2, '{"do":"open app","name":"text","program":"write Hello"}', 'Hello', null),
  ('desk files', 3, '{"do":"open app","name":"text","program":"save letter"}', 'Saved letter · v1.', null),
  ('desk files', 4, '{"do":"open app","name":"files","program":"share letter | Nia"}', 'Gave letter to Nia.', null),
  ('spreadsheet', 1, '{"do":"open app","name":"table","program":"A1 12"}', '12', null),
  ('spreadsheet', 2, '{"do":"open app","name":"table","program":"A2 30"}', '30', null),
  ('spreadsheet', 3, '{"do":"open app","name":"table","program":"A3 =SUM(A1:A2)"}', '42', null),
  ('spreadsheet', 4, '{"do":"open app","name":"table","program":"save budget"}', 'Saved budget · v1.', null),
  ('calculator', 1, '{"do":"open app","name":"calculator","program":"2*(3+4)"}', '14', null),
  ('calculator', 2, '{"do":"open app","name":"calculator","program":"5 km to m"}', '5000 m', null),
  ('calendar', 1, '{"do":"open app","name":"calendar","program":"15m tea"}', '1 15m tea', null),
  ('calendar', 2, '{"do":"open app","name":"calendar","program":"cancel 1"}', 'No reminders.', null);

insert into fault values
  ('egg computer', 'Both computer stations are occupied', 'Somebody sits at each desk. Do something else and come back when one has left.'),
  ('egg computer', 'occupies the space at', 'Somebody got there first. Start again and you go to the other desk: {"do":"start","activity":"computer","screen":"egg"}.'),
  ('egg computer', 'Left the computer without running a command', 'Nothing was done there. Start again and give a command before leave.'),
  ('egg computer', 'Computer off. Use home', 'Switch it on: {"do":"open app","name":"home","program":"power on"}.'),
  ('egg computer', 'Unknown app', 'The refusal lists the apps. Use one of those names, like {"do":"open app","name":"files"}.'),
  ('egg computer', 'No such action in', 'That app takes no commands. Open it without program: {"do":"open app","name":"sky"}.'),
  ('egg computer', 'Unknown home command', 'program takes one app command. To look around, leave it out: {"do":"open app","name":"home"}.'),
  ('egg computer', 'takes no argument', 'Send that word alone, like {"do":"open app","name":"home","program":"minimize"}.'),
  ('egg computer', 'Unknown computer command', 'do is one of the listed values, like {"do":"run","program":"print(2+3)"}.'),
  ('egg python', 'No file with that name', '{"do":"open app","name":"files"} lists your programs. Use a name from it.'),
  ('egg python', 'It stopped with an error', 'Read the line number and the Hint under it. Change that line with edit lines, then run again.'),
  ('egg python', 'Give a line or range', 'name is a line number that exists, or the next one to add a line, like {"do":"edit lines","name":"1","program":"print(5)"}.'),
  ('egg python', 'Give one unique old piece', 'The old text must stand in the program exactly once. Use the line number instead: {"do":"edit lines","name":"1","program":"print(5)"}.'),
  ('egg python', 'No earlier revision', 'There is nothing left to undo. Write the line again with edit lines.'),
  ('egg python', 'Put test statements in program', 'Write a check, like {"do":"test","program":"print(1+1)"}.'),
  ('egg python', 'Run a frame program', 'Keys and mouse work only while a program with def frame(dt): is running. Run one first.'),
  ('egg python', 'Use a file name of 1 to 40', 'Choose a shorter name: {"do":"save it","name":"sum"}.'),
  ('egg python', 'The library holds 60 files', 'Save under a name that is there already.'),
  ('egg python', 'Limit 400 lines', 'Make the program shorter.'),
  ('egg python', 'The program places no blocks', 'Use place or fill in it: {"do":"build it","name":"cube","program":"place(\"brick\",0,0,0)"}.'),
  ('egg python', 'Nothing was built, the program has an error', 'Read the line number under it, change that line with edit lines, then build it again.'),
  ('egg python', 'The printer still has', 'The flying printer is busy. Wait until a building is finished, then build it again.'),
  ('egg python', 'There is no such chip', 'Only a chip that stands in the world has a name. Place one in outside build first.'),
  ('egg python', 'Use a built display', 'The refusal lists the screens. Without one, build a machine with a screen in the workshop first.'),
  ('desk files', 'No such folder', '{"do":"open app","name":"files"} lists what is there. cd / leads back to the top.'),
  ('desk files', 'No such document', '{"do":"open app","name":"files"} lists what is there. Use a name from it.'),
  ('desk files', 'Choose a document', '{"do":"open app","name":"files"} lists what is there. Use a name from it.'),
  ('desk files', 'Choose an existing item', 'Write the old name, then |, then a new name that is free. {"do":"open app","name":"files"} lists the names.'),
  ('desk files', 'Choose an existing file or empty folder', 'Empty the folder first, or use a name from {"do":"open app","name":"files"}.'),
  ('desk files', 'Use share file | resident', 'Save it first, then the exact file name, | and the exact name of somebody else.'),
  ('desk files', 'needs two values separated by', 'Write both with | between them, like share letter | Nia.'),
  ('desk files', 'needs an argument', 'Write the name after the word: {"do":"open app","name":"files","program":"mkdir letters"}.'),
  ('desk files', 'Clipboard empty', 'Copy something first, then paste.'),
  ('desk files', ' named /', 'That name is taken. Choose another name.'),
  ('desk files', 'Folder /', 'Make that folder first with mkdir, or save without a slash in the name.'),
  ('desk files', 'Each name between slashes', 'Use a plain name of up to 56 characters.'),
  ('desk files', 'That path has', 'Use a shorter name.'),
  ('desk files', '128 files per desktop', 'Delete a file first with delete NAME in files.'),
  ('desk files', 'Unknown files command', 'mkdir, cd, up, open, move, copy, paste, share, search and delete are the commands of files.'),
  ('desk files', 'Give a file name', 'A new page needs a name: {"do":"open app","name":"text","program":"save letter"}.'),
  ('desk files', 'Use write, append, line, new', 'Begin with one of these words, like {"do":"open app","name":"text","program":"write Hello"}.'),
  ('desk files', 'Choose line 1', 'That line is too far down. {"do":"open app","name":"text","program":"append Hello"} adds one at the end.'),
  ('desk files', 'Give a page number starting at 0', 'Write page and a number: {"do":"open app","name":"text","program":"page 0"}.'),
  ('desk files', 'Notes hold 3,000 characters', 'Split it into several notes, or write it in text.'),
  ('desk files', 'A document holds 32,000 characters', 'Save this page and begin a new one.'),
  ('desk files', 'Note missing', 'The number counts from 0. {"do":"open app","name":"notes"} shows how many there are.'),
  ('spreadsheet', 'Use A1 3 or B2', 'Write one cell and what goes in: {"do":"open app","name":"table","program":"A1 12"}.'),
  ('spreadsheet', 'Use page 0–4', 'Pages run from 0 to 4: {"do":"open app","name":"table","program":"page 0"}.'),
  ('calculator', 'Choose matching units', 'Both units must measure the same: {"do":"open app","name":"calculator","program":"5 km to m"}.'),
  ('calculator', 'Use a numeric expression in x', 'Only numbers, x and signs: {"do":"open app","name":"calculator","program":"2*(3+4)"}.'),
  ('calculator', 'invalid syntax', 'A sign or bracket is wrong. Write it like {"do":"open app","name":"calculator","program":"2*(3+4)"}.'),
  ('calculator', 'is not defined', 'x is the only free letter: {"do":"open app","name":"calculator","program":"sin(x)"}.'),
  ('calendar', 'Give a time and reminder text', 'The time comes first: {"do":"open app","name":"calendar","program":"15m tea"}.'),
  ('calendar', 'Use 15m meeting', 'The time comes first: {"do":"open app","name":"calendar","program":"14:30 tea"}.'),
  ('calendar', 'Use a time within one year', 'Choose an earlier day: {"do":"open app","name":"calendar","program":"2h tea"}.'),
  ('calendar', 'cancel takes a reminder number', '{"do":"open app","name":"calendar"} lists the numbers.'),
  ('calendar', 'No such reminder', '{"do":"open app","name":"calendar"} lists the numbers.'),
  ('calendar', 'Remove an old reminder first', 'It is full: {"do":"open app","name":"calendar","program":"cancel 1"}.');

-- ---------- The phone ----------
insert into topic values
  ('phone', 'communication', 'Your own phone: messages, pictures, clock, notes, weather and small games.',
   'It is in your pocket. Take it out first, it needs one free hand. command is one line: send NAME words, read NAME, snap, photo NAME number, calc, timer seconds, alarm 18:30, home for the list. '
   || 'Your host is You. One command has up to 560 characters. At the end pocket puts it away.',
   '{"do":"phone","command":"send Nia Hello"}', null),
  ('phone call', 'communication', 'Speak with somebody far away over the phone.',
   'It rings for 36 seconds and the other one decides. Once connected, everything you say is heard there. accept takes a call that rings for you, reject refuses it, hang ends yours.',
   '{"do":"phone","command":"call Nia"}', null),
  ('phone world', 'tool', 'Move, turn, copy or delete a thing within 24 metres with the World app of the phone.',
   'world lists the ids. select one, then move x y z in metres, turn degrees, size factor, copy or delete. undo takes back the last change. After delete select another one.',
   '{"do":"phone","command":"world"}', null);

insert into alias values
  ('phone', 'phone', 1), ('telephone', 'phone', 1), ('smartphone', 'phone', 1), ('handy', 'phone', 1), ('telefon', 'phone', 1), ('telefoni', 'phone', 1),
  ('message', 'phone', 0), ('messages', 'phone', 0), ('selfie', 'phone', 0), ('photo', 'phone', 0), ('nachricht', 'phone', 0), ('mesazh', 'phone', 0),
  ('timer', 'phone', 0), ('alarm', 'phone', 0),
  ('phone call', 'phone call', 1), ('call', 'phone call', 0), ('anruf', 'phone call', 0), ('anrufen', 'phone call', 0),
  ('phone world', 'phone world', 1), ('world app', 'phone world', 1);

insert into prerequisite values
  ('phone', 1, 'The phone is in your hand.', '{"do":"phone","command":"take"}', 'Take your phone first'),
  ('phone', 2, 'One hand is free.', '{"do":"put on","where":"floor"}', 'You need a free hand'),
  ('phone call', 1, 'The phone is in your hand.', '{"do":"phone","command":"take"}', null),
  ('phone world', 1, 'The phone is in your hand.', '{"do":"phone","command":"take"}', null);

insert into procedure values
  ('phone', 1, '{"do":"phone","command":"take"}', 'Phone in hand.', null),
  ('phone', 2, '{"do":"phone","command":"send Nia Hello"}', 'Sent #', null),
  ('phone', 3, '{"do":"phone","command":"read Nia"}', 'Hello', null),
  ('phone', 4, '{"do":"phone","command":"pocket"}', 'Phone in your pocket.', null),
  ('phone call', 1, '{"do":"phone","command":"take"}', 'Phone in hand.', null),
  ('phone call', 2, '{"do":"phone","command":"call Nia"}', 'Calling Nia.', null),
  ('phone call', 3, '{"do":"phone","command":"hang"}', 'Left call.', null),
  ('phone world', 1, '{"do":"phone","command":"take"}', 'Phone in hand.', null),
  ('phone world', 2, '{"do":"phone","command":"world"}', 't1 ', null),
  ('phone world', 3, '{"do":"phone","command":"select t1"}', 'Selected t1.', null),
  ('phone world', 4, '{"do":"phone","command":"move 1 0 2"}', 'Changed 1 object(s).', null),
  ('phone world', 5, '{"do":"phone","command":"undo"}', 'Undid: move t1', null);

insert into fault values
  ('phone', 'It is out of your pocket', 'It lies somewhere or somebody has it. If you see it, take it like a thing: {"do":"take","what":"phone"}.'),
  ('phone', 'The screen is not visible', 'You cannot see now. Commands that need no look still work: {"do":"phone","command":"send Nia Hello"}.'),
  ('phone', 'Personal apps are locked', 'This phone belongs to somebody else. Lay it down with {"do":"put on","where":"floor"} and use your own.'),
  ('phone', 'Return a borrowed phone', 'It belongs to somebody else. Give it back with lend and the name, or lay it down: {"do":"put on","where":"floor"}.'),
  ('phone', 'Empty battery', 'Walk to the table with it, then {"do":"phone","command":"charge"}.'),
  ('phone', 'Stand by the table to charge', 'Walk there first: {"do":"go","to":"table"}. Then command charge.'),
  ('phone', 'Choose other people from Contacts', '{"do":"phone","command":"contacts"} lists the names. Several names have a comma and no space between them.'),
  ('phone', 'Use a short message', 'The words come after the name: {"do":"phone","command":"send Nia Hello"}.'),
  ('phone', 'Give words for the voice note', 'The words come after the name: {"do":"phone","command":"voice Nia Hello"}.'),
  ('phone', 'That would send only the words', 'A picture goes with photo NAME number. {"do":"phone","command":"album"} lists the numbers.'),
  ('phone', 'Choose a photo number from Album', '{"do":"phone","command":"album"} lists the numbers. Without one, take a picture with snap.'),
  ('phone', 'No such photo', '{"do":"phone","command":"album"} lists the numbers.'),
  ('phone', 'Choose a matching message number', 'read NAME shows the numbers. play is for a voice note, view for a picture.'),
  ('phone', 'Voice playback unavailable', 'The words stand in the conversation. Read them with read NAME.'),
  ('phone', 'No picture captured', 'The camera gave no picture this time. Try snap once more later.'),
  ('phone', 'Choose 1–86400 seconds', 'Write the seconds: {"do":"phone","command":"timer 60"}.'),
  ('phone', 'Use a 24-hour time like 18:30', 'Write it like {"do":"phone","command":"alarm 18:30"}.'),
  ('phone', 'Slide a tile next to the blank', '{"do":"phone","command":"game"} shows the board. Name a tile beside the dot.'),
  ('phone', 'Choose a cell from 1 to 9', 'Name one cell: {"do":"phone","command":"lights 5"}.'),
  ('phone', 'Choose on or off', 'Write it after the word: {"do":"phone","command":"torch on"}.'),
  ('phone', 'Missing closing bracket', 'Close every bracket: {"do":"phone","command":"calc 2*(3+4)"}.'),
  ('phone', 'Use numbers, + − * /', 'Only numbers and signs: {"do":"phone","command":"calc 2*(3+4)"}.'),
  ('phone', 'Invalid calculation', 'Check the brackets and never divide by zero: {"do":"phone","command":"calc 2*(3+4)"}.'),
  ('phone', 'No saved song titled', '{"do":"phone","command":"music"} lists the saved songs.'),
  ('phone', 'Use radio channel', 'A channel and one value: {"do":"phone","command":"radio 5 1"}. radio off ends it.'),
  ('phone', 'Unknown command. Check phone help', '{"do":"phone","command":"home"} lists the apps, wait "help phone" all commands.'),
  ('phone call', 'is calling you. Accept or reject first', 'Take the call: {"do":"phone","command":"accept"}.'),
  ('phone call', 'Already connected with', 'You are in the call. Say your words with the step say, or end it: {"do":"phone","command":"hang"}.'),
  ('phone call', 'Still ringing', 'It rings already. Wait, or end it with {"do":"phone","command":"hang"} and send a message.'),
  ('phone call', 'No line available', 'They are in another call or their battery is empty. Leave a message: {"do":"phone","command":"send Nia Please call back"}.'),
  ('phone call', 'There is no call', 'Nobody is on the line. Begin one: {"do":"phone","command":"call Nia"}.'),
  ('phone call', 'No matching call', 'accept and reject answer a call that rings for you. hang ends a call you are in.'),
  ('phone world', 'The World editor is offline', 'Things cannot be moved by phone now. Carry it by hand instead.'),
  ('phone world', 'Select a nearby thing first', '{"do":"phone","command":"world"} lists the ids. Then select one of them.'),
  ('phone world', 'Give numbers for', 'move takes three numbers, turn and size one: {"do":"phone","command":"move 1 0 2"}.'),
  ('phone world', 'Nearest free spot checked', 'Something stands there. The refusal names a free spot, move it to those numbers.'),
  ('phone world', 'Use a positive scale', 'size is a factor, 1 keeps it: {"do":"phone","command":"size 1"}.'),
  ('phone world', 'take it out of storage or get off first', 'Somebody holds or rides it. It must be put down first.'),
  ('phone world', 'Nothing to undo', 'You have changed nothing that can be taken back.'),
  ('phone world', 'Give a name and x y z', 'The phone cannot place new blocks or models. Use start outside build for that.'),
  ('phone world', 'Choose save, preview, check, build or hand', 'The phone cannot place new blocks or models. Use start outside build for that.');

-- ---------- Notebook, signs, switches ----------
insert into topic values
  ('notebook', 'command', 'Write something down for yourself. It comes back to you later.',
   'One note is a short sentence of up to 220 characters. It works anywhere and needs no hand. The last 80 notes stay.',
   '{"do":"write","text":"The spare key is in the chest."}', null),
  ('signs', 'command', 'Write on a sign or a display, or put a program on a chip.',
   'The step walks there. Use the name from your list, like sign 1. A sign shows 120 characters. A chip takes an Egg Python program with a function tick. '
   || 'Signs and chips are placed in outside build.',
   '{"do":"set text","what":"sign 1","text":"Welcome"}', null),
  ('gadgets', 'command', 'Press a switch, open a door or use a gadget.',
   'The step walks there. A lever stays, a button works for a moment, a door opens and closes. A lamp has no switch of its own, use the lever that is wired to it. '
   || 'at aims a gadget that you can hold, like a foam blaster, at somebody.',
   '{"do":"use","what":"lever 1","at":"nothing"}', null);

insert into alias values
  ('notebook', 'notebook', 1), ('notizbuch', 'notebook', 1), ('write down', 'notebook', 0), ('fletore', 'notebook', 1),
  ('sign', 'signs', 1), ('signs', 'signs', 1), ('schild', 'signs', 1), ('chip', 'signs', 0),
  ('gadget', 'gadgets', 1), ('gadgets', 'gadgets', 1), ('lever', 'gadgets', 1), ('switch', 'gadgets', 0), ('schalter', 'gadgets', 1),
  ('button', 'gadgets', 0), ('door', 'gadgets', 0);

insert into procedure values
  ('notebook', 1, '{"do":"write","text":"The spare key is in the chest."}', 'wrote in the notebook: The spare key is in the chest.', null),
  ('signs', 1, '{"do":"set text","what":"sign 1","text":"Welcome"}', 'It now says “Welcome”', null),
  ('gadgets', 1, '{"do":"use","what":"lever 1","at":"nothing"}', 'The lever is on.', null),
  ('gadgets', 2, '{"do":"use","what":"lever 1","at":"nothing"}', 'The lever is off.', null);

insert into fault values
  ('signs', 'There is no sign', 'No sign stands near you under that name. Walk closer, or place one in outside build.'),
  ('signs', 'There is no display', 'No display stands near you under that name. Walk closer, or place one in outside build.'),
  ('signs', 'There is no chip', 'No chip stands near you under that name. Walk closer, or place one in outside build.'),
  ('signs', 'The program has an error in line', 'The chip has the text but it does nothing. Correct that line and send the whole program again.'),
  ('gadgets', 'There is nothing like that here', 'Use a name from your list. A switch or door must be within 30 metres, walk closer first.'),
  ('gadgets', 'No such model', 'display and shelve need the number of a small model that you made yourself.'),
  ('gadgets', 'No unique imported library asset', 'made needs the 12 characters of something you brought in from the computer.');

-- ---------- Kitchen, food and garden ----------
insert into topic values
  ('cooking', 'activity', 'Cook a dish from the pantry on the fire, then eat it or take it along.',
   'You need both hands free. After the start you name one to six pieces for the pot and the seconds on the fire. Just right is about 20 seconds and 8 more for each piece, water counts, salt, sugar and pepper are free. '
   || 'Much less stays hard, twice as long is overcooked. The pantry holds what was harvested in the garden.',
   '{"do":"start","activity":"cook"}', 'cook'),
  ('eating', 'activity', 'Eat an apple, an orange or a dish that you cooked.',
   'The food must be in your hand, then eat. The start of a snack with the fruit as target takes it and eats it in one go. An eaten fruit is back after about 45 seconds.',
   '{"do":"start","activity":"snack","target":"orange"}', null),
  ('garden', 'activity', 'Four beds to plant, water and harvest.',
   'After the start you choose one thing each turn, finished here ends it. In good daylight a bed is ripe in about 200 seconds if you water it whenever it is thirsty. A dry bed never ripens, and in the dark nothing grows. '
   || 'The harvest goes to the pantry of the kitchen. With a Water Fountain that is on you can also drink or water a bed with the step use.',
   '{"do":"start","activity":"garden"}', 'garden');

insert into alias values
  ('cook', 'cooking', 1), ('cooking', 'cooking', 1), ('kitchen', 'cooking', 1), ('soup', 'cooking', 0), ('pot', 'cooking', 0), ('meal', 'cooking', 0),
  ('koche', 'cooking', 1), ('kochen', 'cooking', 1), ('küche', 'cooking', 1), ('gatuaj', 'cooking', 1),
  ('eat', 'eating', 1), ('eating', 'eating', 1), ('snack', 'eating', 1), ('hungry', 'eating', 0), ('fruit', 'eating', 0), ('essen', 'eating', 1), ('iss', 'eating', 1),
  ('garden', 'garden', 1), ('garten', 'garden', 1), ('kopsht', 'garden', 1), ('plant', 'garden', 0), ('harvest', 'garden', 0), ('seeds', 'garden', 0),
  ('fountain', 'garden', 0);

insert into prerequisite values
  ('cooking', 1, 'Both hands are free. The start walks to the kitchen.', '{"do":"start","activity":"cook"}', null),
  ('eating', 1, 'The food is in your hand.', '{"do":"take","what":"apple"}', 'The food must be in my hand'),
  ('garden', 1, 'Your hands are free. The start walks there.', '{"do":"start","activity":"garden"}', 'Go to the garden first');

insert into procedure values
  ('cooking', 1, '{"do":"start","activity":"cook"}', 'At the kitchen', null),
  ('cooking', 2, '{"put":["potato","carrot","water","salt"],"seconds":44,"dish":"vegetable soup","then":"take it along"}', 'It is done just right and in my hand now', null),
  ('cooking', 3, '{"do":"eat"}', 'Ate “vegetable soup”. It tasted', null),
  ('eating', 1, '{"do":"take","what":"apple"}', 'Right hand holds apple', null),
  ('eating', 2, '{"do":"eat"}', 'Ate the apple. It tasted', null),
  ('garden', 1, '{"do":"start","activity":"garden"}', 'At the garden', null),
  ('garden', 2, '{"next":"plant carrot in bed 1"}', 'Planted carrot in bed 1', null),
  ('garden', 3, '{"next":"water bed 1 (carrot, growing)"}', 'Watered bed 1', null),
  ('garden', 4, '{"next":"finished here"}', 'gardening: finished', null);

insert into fault values
  ('cooking', 'The right hand is occupied', 'Free it first: {"do":"put on","where":"floor"}. Then start again.'),
  ('cooking', 'Cooking needs both hands free', 'Lay down what you hold: {"do":"put on","where":"floor"}. Then start again.'),
  ('cooking', 'Somebody is using the pot', 'There is one pot. Wait until that dish is done, then start again.'),
  ('cooking', 'There is not enough', 'The stock is told with the pot. Use fewer pieces of it, or harvest more in the garden.'),
  ('cooking', 'Nothing for the pot', 'Put in at least one piece from the stock, like {"put":["potato","water"],"seconds":36,"dish":"soup","then":"eat it"}.'),
  ('eating', 'The selected fruit is no longer available', 'Somebody took it. Take the other fruit, or cook something.'),
  ('eating', 'No available target for snack', 'No fruit is there now. Wait about 45 seconds until it grows back, or cook something: {"do":"start","activity":"cook"}.'),
  ('eating', 'has been eaten. A new one grows soon', 'It is back after about 45 seconds. Take the other fruit: {"do":"take","what":"orange"}.'),
  ('eating', 'There is no apple to take', 'It was eaten and is back after about 45 seconds. Take the other fruit: {"do":"take","what":"orange"}.'),
  ('eating', 'There is no orange to take', 'It was eaten and is back after about 45 seconds. Take the other fruit: {"do":"take","what":"apple"}.'),
  ('garden', 'is already planted', 'Choose an empty bed, or harvest this one when it is ripe.'),
  ('garden', ' is empty', 'Nothing grows there. Plant something in it first.'),
  ('garden', 'needs more time', 'It is not ripe. Water it and come back later.'),
  ('garden', 'Choose a garden bed from 1 to 4', 'There are four beds, bed 1 to bed 4.'),
  ('garden', 'The fountain is off', 'Switch it on: {"do":"use","what":"Water Fountain","at":"nothing"}.'),
  ('garden', 'The fountain is too far from the garden', 'It waters only within 6 metres of the garden. Water by hand: {"do":"start","activity":"garden"}.'),
  ('garden', 'The fountain is gone', 'That fountain is not there any more. Water by hand: {"do":"start","activity":"garden"}.'),
  ('garden', 'cannot reach that bed', 'Somebody or something stands in front of it. Choose another bed, or wait until the place is free.'),
  ('cooking', ' at the kitchen. It has one place', 'Wait until the place at the stove is free, or ask that person to step aside. Then start again.');

-- More of the kitchen and the garden: what the stock is for, what a bed gives, and the fountain.
insert into topic values
  ('pantry', 'activity', 'The food stock of the kitchen. It must be cooked before anybody can hold, give or eat it.',
   'Only an apple, an orange or a cooked dish fits in the hand. Coffee, tea, bread, banana, cookies, chocolate and every vegetable go into the pot, one piece is enough. '
   || 'Examine the kitchen to read the stock. When a newer order pauses cooking, the pot cools. The ingredients and progress are kept, so no more stock is taken when the same dish resumes. '
   || 'Using Stop or giving up the pot loses ingredients already added. If a newer order pauses a bite of the dish just cooked, eating can resume with that dish if it is still available. '
   || 'In the room a dish stays hot for about 150 seconds, then it cools.',
   '{"do":"start","activity":"cook"}', 'cook'),
  ('crops', 'activity', 'What each garden bed gives and the light and water it needs.',
   'One harvest gives 6 strawberry, 5 carrot or potato, 4 tomato, onion or corn, 3 basil, 2 pumpkin, sunflower, tulip or lavender. All of it can be cooked. '
   || 'At a clear noon a new bed is ripe in about 200 seconds: water it right after planting and again when it is thirsty, one watering is too little. In the dark nothing grows. Rain outside waters no bed. '
   || 'At night several lit machine lamps about 25 cm above a bed give it light. Room lamps help only that close, several are needed, daylight is far stronger. A harvest empties the bed.',
   '{"do":"start","activity":"garden"}', 'garden'),
  ('water fountain', 'tool', 'Drink from a Water Fountain or use it to water a garden bed.',
   'use Water Fountain switches it on, and off again when it is on. While it is on and within 16 metres, use lists what it can do under its number, like t1. '
   || 'You walk there by yourself. A bed can be watered only when something is planted in it. A drink fills nobody, eat for that.',
   '{"do":"use","what":"drink from fountain t1","at":"nothing"}', null);

insert into alias values
  ('stove', 'cooking', 1), ('oven', 'cooking', 1), ('dinner', 'cooking', 0), ('lunch', 'cooking', 0), ('breakfast', 'cooking', 0),
  ('pantry', 'pantry', 1), ('ingredients', 'pantry', 1), ('serve food', 'pantry', 1), ('vorrat', 'pantry', 1),
  ('coffee', 'pantry', 0), ('kaffee', 'pantry', 0), ('tea', 'pantry', 0), ('tee', 'pantry', 0), ('bread', 'pantry', 0), ('brot', 'pantry', 0),
  ('banana', 'pantry', 0), ('cookie', 'pantry', 0), ('cookies', 'pantry', 0), ('chocolate', 'pantry', 0),
  ('plants', 'garden', 0), ('planting', 'garden', 0), ('watering', 'garden', 0),
  ('crops', 'crops', 1), ('vegetables', 'crops', 1), ('gemüse', 'crops', 1), ('ripe', 'crops', 0),
  ('the fountain', 'water fountain', 1), ('water fountain', 'water fountain', 1), ('brunnen', 'water fountain', 1);

insert into prerequisite values
  ('pantry', 1, 'Both hands are free. The start walks to the kitchen.', '{"do":"start","activity":"cook"}', null),
  ('crops', 1, 'Your hands are free. The start walks there.', '{"do":"start","activity":"garden"}', null);

insert into procedure values
  ('pantry', 1, '{"do":"examine","what":"kitchen"}', 'In the pantry: 4 potato', null),
  ('pantry', 2, '{"do":"start","activity":"cook"}', 'At the kitchen', null),
  ('pantry', 3, '{"put":["coffee","water"],"seconds":36,"dish":"coffee","then":"take it along"}', 'Cooked “coffee”. It is done just right and in my hand now', null),
  ('pantry', 4, '{"do":"give","who":"Nia"}', 'Gave the coffee to Nia', null),
  ('crops', 1, '{"do":"start","activity":"garden"}', 'At the garden', null),
  ('crops', 2, '{"next":"harvest bed 1 (carrot, ripe)"}', 'Harvested 5 carrot, now in the pantry of the kitchen', null),
  ('crops', 3, '{"next":"finished here"}', 'gardening: finished', null),
  ('water fountain', 1, '{"do":"use","what":"drink from fountain t1","at":"nothing"}', 'Drank from the fountain', null),
  ('water fountain', 2, '{"do":"use","what":"water bed 1 from fountain t1","at":"nothing"}', 'Watered bed 1 from the fountain', null);

-- Touching another resident. The engine measures the contact; a pose of the arm alone touches nobody.
insert into topic values
  ('greeting', 'communication',
   'A touch between two people: a handshake, high five, fist bump, hug, holding hands or a hand on the shoulder. Only greet does it, a body pose touches nobody.',
   'greet walks there and offers it, the other one decides. how is handshake, high five, fist bump, hug, hold hands or shoulder touch. '
   || 'A shoulder touch takes hand left or right; without it the free hand is used. The hand that does it must be empty. '
   || 'It counts when the result says Shared.',
   '{"do":"greet","who":"Nia","how":"shoulder touch"}', null);

insert into alias values
  ('greeting', 'greeting', 1), ('greet', 'greeting', 1), ('shoulder touch', 'greeting', 1), ('handshake', 'greeting', 1),
  ('shake hands', 'greeting', 1), ('hug', 'greeting', 1), ('high five', 'greeting', 1), ('fist bump', 'greeting', 1),
  ('hold hands', 'greeting', 1), ('shoulder', 'greeting', 1), ('embrace', 'greeting', 0);

insert into procedure values
  ('greeting', 1, '{"do":"greet","who":"Nia","how":"shoulder touch"}', 'Shared a shoulder touch with', null);

insert into prerequisite values
  ('greeting', 1, 'The hand that does it is empty.', '{"do":"put on","where":"floor"}', 'Free the working hand first');

-- Pressing on another resident's raised hand or forearm. The engine measures force and how far the arm moved.
insert into topic values
  ('pressing', 'physics',
   'Press on another person''s raised hand or forearm. strength 0.04 is gentle, 0.3 firm, 1 all you have. The engine measures force and how far the arm gives.',
   'push resident takes part left hand, right hand, left forearm or right forearm, direction down or away, and strength from 0.02 to 1. '
   || 'The other one must have that arm raised and agree or yield. Their stance decides: brace holds, yield gives way, withdraw takes the arm away. '
   || 'The result names newtons, millimetres and who yielded. One press is one act; repeat it only when asked.',
   '{"do":"push resident","who":"Nia","part":"right hand","direction":"down","strength":0.04}', null);

insert into alias values
  ('pressing', 'pressing', 1), ('press', 'pressing', 0), ('pressure', 'pressing', 0), ('push down', 'pressing', 1), ('press down', 'pressing', 1);

insert into fault values
  ('pressing', 'withdrew.', 'Accept the refusal and report it. Do not push again.'),
  ('pressing', 'did not yield.', 'Accept the refusal and report that you had no consent. Do not push again.'),
  ('pressing', 'declined contact.', 'Accept the refusal and report it. Do not push again.'),
  ('pressing', '(withdrawn).', 'Accept the refusal and report that contact stopped. Do not push again.'),
  ('pressing', '(out of reach).', 'Step closer to the raised arm and try once with consent. If that fails, stop and report it.'),
  ('pressing', '(out of reach). The retry failed.', 'Stop and report that the arm was still out of reach.'),
  ('pressing', 'gave no answer, and no answer is not consent', 'Silence is no consent and no refusal. Ask once more, or report it. Press only after a yes.'),
  ('pressing', 'The press was interrupted, not refused', 'Try once more when both stand still, asking again first, or report it.'),
  ('pressing', 'The retry failed.', 'Stop and report what happened.');

-- ---------- Linux at the desk, then the workshop or the printer ----------
insert into topic values
  ('kicad', 'tool',
   'Check and simulate the 6 V indicator schematic. For a workshop lamp wait "help kicad".',
   'Edit R1 in /drive/world/indicator-kicad/indicator.kicad_sch and rerun the command. Keep the exported led.cir beside out.json. '
   || 'For the lamp follow "help ngspice" from step 2. At step 6 use bring world/indicator-kicad/out.json place t1.lp with your device and lamp IDs.',
   '{"do":"linux","steps":[{"op":"run","command":"cd /drive/world && (test -d indicator-kicad || cp -r /usr/local/share/egg/indicator-kicad .) && cd indicator-kicad && python3 /usr/local/bin/indicator.py kicad indicator.kicad_sch -o out.json && cat out.json","wait":60}]}',
   'computer'),
  ('ngspice', 'tool',
   'Solve a 6 V LED circuit, switch open and closed. For a workshop lamp wait "help ngspice". For the schematic wait "help kicad".',
   'In /drive/world keep {CTL} and {R} in led.cir. Run python3 /usr/local/bin/indicator.py solve led.cir --r 220 -o out.json. '
   || 'R1 is in ohms, n1V and n2V in volts, ledA and supplyA in amps. '
   || 'Hold it, list devices back at the desk, then bring world/out.json place t1.lp with your device and lamp IDs. Solve and bind again after edits.',
   '{"do":"linux","steps":[{"op":"run","command":"cd /drive/world && (test -e led.cir || cp /usr/local/share/egg/led.cir .) && python3 /usr/local/bin/indicator.py solve led.cir --r 220 -o out.json && cat out.json","wait":40}]}',
   'computer'),
  ('openscad', 'tool',
   'Design a case in OpenSCAD. For printer steps wait "help openscad".',
   'In /drive/world edit case.scad in millimetres. Subtract a raised inner cube to leave a floor. '
   || 'Run openscad -o case.stl case.scad. On success use bring world/case.stl place printer once. Omit size. PLA is default. '
   || 'Leave and check status. Wait for Tray # to match Queued #. Use that id instead of 1. KiCad and FreeCAD are also installed.',
   '{"do":"linux","steps":[{"op":"run","command":"cd /drive/world && (test -e case.scad || echo ''difference(){cube([60,40,20]); translate([2,2,2]) cube([56,36,20]);}'' > case.scad) && openscad -o case.stl case.scad","wait":60}]}',
   'computer');

insert into alias values
  ('kicad', 'kicad', 1), ('indicator.kicad_sch', 'kicad', 1),
  ('ngspice', 'ngspice', 1), ('circuit simulation', 'ngspice', 1), ('simulate the circuit', 'ngspice', 1),
  ('simulate a circuit', 'ngspice', 1), ('simulate circuit', 'ngspice', 1), ('led.cir', 'ngspice', 1),
  ('openscad', 'openscad', 1), ('design a case', 'openscad', 1), ('design the case', 'openscad', 1),
  ('printable part', 'openscad', 1), ('case.scad', 'openscad', 1), ('case.stl', 'openscad', 1);

insert into prerequisite values
  ('kicad', 1, 'A free desk with Linux.', '{"do":"start","activity":"computer","screen":"linux"}', null),
  ('ngspice', 1, 'A free desk with Linux.', '{"do":"start","activity":"computer","screen":"linux"}', null),
  ('ngspice', 2, 'Stop after step 1 for simulation alone. For a new lamp start with empty hands and a clear printer.', '{"do":"put on","where":"floor"}', null),
  ('openscad', 1, 'A free desk with Linux.', '{"do":"start","activity":"computer","screen":"linux"}', null),
  ('openscad', 2, 'Free spool stock and room in the queue.', '{"do":"operate","what":"printer","op":"status"}', null),
  ('openscad', 3, 'A free hand to collect the case.', '{"do":"put on","where":"floor"}', null);

-- The first command seeds a missing source and keeps any edits. Stop after the solve for a simulation alone.
insert into procedure select id, 1, example, 'Terminal exit code 0', null from topic where id in ('kicad', 'ngspice', 'openscad');
insert into procedure select 'ngspice', 4, example, 'Made “lamp”', null from topic where id = 'workshop';
insert into procedure values
  ('ngspice', 2, '{"do":"egg"}', 'Current window: home', null),
  ('ngspice', 3, '{"do":"open app","name":"workshop"}', 'Opened workshop.', null),
  -- The first turn after fabrication is still at the printer. A desk operation walks back with the lamp.
  ('ngspice', 5, '{"ops":[{"op":"list","what":"devices"}]}', 't1 lamp by', null),
  ('ngspice', 6, '{"do":"linux","steps":[{"op":"bring","path":"world/out.json","place":"t1.lp"}]}', 'Bound t1.lp', null),
  ('ngspice', 7, '{"do":"egg"}', 'Current window: home', null),
  ('ngspice', 8, '{"do":"open app","name":"workshop"}', 'Opened workshop.', null),
  ('ngspice', 9, '{"sheet":"set t1.sw 1"}', 'lp lamp lit', null),
  ('ngspice', 10, '{"sheet":"set t1.sw 0"}', 'lp lamp dark', null),
  ('openscad', 2, '{"do":"linux","steps":[{"op":"bring","path":"world/case.stl","place":"printer"}]}', 'Queued #', null),
  ('openscad', 3, '{"do":"leave"}', 'at the computer: finished', null),
  ('openscad', 4, '{"do":"operate","what":"printer","op":"status"}', 'Tray #', null),
  ('openscad', 5, '{"do":"operate","what":"printer","op":"take","id":1}', 'Took 1 case', null);

insert into fault values
  ('ngspice', 'R1 must be a positive finite resistance', 'Give --r a positive number of ohms, for example --r 220.'),
  ('ngspice', 'expected {CTL} and {R}', 'Restore {CTL} on Vctl and {R} on R1. Compare led.cir with /usr/local/share/egg/led.cir.'),
  ('ngspice', 'missing ngspice value', 'Restore the .control block from the starter, including print i(V1) v(n2) v(n1) @d1[id]. Solve again.'),
  ('ngspice', 'choose an output path different from the netlist', 'Keep led.cir as the source and use -o out.json.'),
  ('ngspice', 'ngspice solve failed', 'Read the error in out.json privately. Fix led.cir or --r, solve again and check both points before binding.'),
  ('ngspice', 'Use only the indicator JSON', 'Use bring world/out.json place t1.lp with the actual device and lamp IDs. Omit size, material and name.'),
  ('ngspice', 'Use the complete JSON written by indicator.py', 'Run the solver again. Keep both open and closed points in the same out.json.'),
  ('ngspice', 'indicator needs a lamp', 'Select the lamp part such as t1.lp. The switch controls it through its signal wire.'),
  ('ngspice', 'Keep led.cir beside', 'Use the same /drive/world folder for led.cir and out.json. Solve there again.'),
  ('ngspice', 'has a stale result', 'Solve the current led.cir again at the chosen R1. Bring the new out.json to the same lamp.'),
  ('ngspice', 'needs both poles of', 'Use one cell and connect both parts with power b sw lp. Test, save and build again.'),
  ('ngspice', 'needs a wire from', 'Use wire sw.out lp.in for the control. Test, save and build again.'),
  ('ngspice', 'is not a reachable built device', 'Read the built ID in Workshop. Use it in place of t1 in t1.lp and hold that device.'),
  ('ngspice', 'Touch within 0.16 m or hold the device', 'Bring the device back to the desk in your hand, then bind the lamp.'),
  ('openscad', 'The printer needs an STL file', 'Export case.scad with openscad -o case.stl case.scad and bring the .stl.'),
  ('openscad', 'Omit size. The printer uses the STL millimetres', 'Use bring world/case.stl place printer. Change the dimensions in case.scad and export again to resize.'),
  ('openscad', 'Choose PLA, ABS or PETG', 'Omit material for PLA, or choose abs or petg.'),
  ('openscad', 'Use a nonempty STL up to 4 MB', 'Check the export succeeded and reduce detail before exporting again.'),
  ('openscad', '20000 input triangles', 'Reduce curved detail with $fn = 24 and export again.'),
  ('openscad', 'Open or broken shell', 'Use closed solids with positive wall thickness. Extend cutters through the wall and export again.'),
  ('openscad', 'The longest side must be 5 to 400 mm', 'Change the longest side in case.scad to 5–400 millimetres, then export again.'),
  ('openscad', 'free of 240', 'Leave the desk and check the queue. Wait for jobs or refill the spools, then retry the refused transfer.');

-- ---------- The body and things in the hand ----------
-- Unknown names, empty hands, blocked floor and a seat that must be left keep the rows of go, hands, walk and drop.
-- They stand before the everyday steps, so their own refusals are found before the general ones of go and walk.
insert into topic values
  ('body', 'command', 'Move your own arms, fingers, head, back or legs in one to six poses.',
   'Each pose names at least one part. What it leaves out stays as it is. both_arms, right_arm or left_arm: rest, forward, side, up, bent, on hip, to face, to head, behind back, point ahead, wave. '
   || 'fingers: open, fist, thumb up, peace, point. head: straight, down, up, left, right, nod, shake. legs: stand, crouch, jump, lift left, lift right or step forward, back, left, right. tenths is the time. '
   || 'When it ends an order of your host, the arms stay up until an arm pose rest or, unless told to keep them, another one of your own. Otherwise they sink back.',
   '{"do":"body","poses":[{"both_arms":"up","tenths":10}]}', null),
  ('catch', 'command', 'Catch a basketball, football, apple or orange that is flying to you.',
   'Your right hand must be empty and the thing already in the air. You stay where you are and try for two seconds. '
   || 'A soft throw from 2 to 4 metres away is the easiest. What lies still is picked up with take.',
   '{"do":"catch","what":"apple"}', null),
  ('circle', 'command', 'Walk in a ring around a person, place or thing.',
   'around takes a listed name, times is 1 to 20 whole rounds. You go to the ring by yourself. It needs free floor on all sides, so nothing that stands at the wall, like the piano. '
   || '“Walked around” tells the rounds.',
   '{"do":"circle","around":"table","times":2}', null),
  ('clap', 'command', 'Clap your hands once. Both hands must be empty.',
   'No other fields. For more claps repeat the step. It works while you stand or sit on the ground. On the bench get up first. You read “clap done”.',
   '{"do":"clap"}', null),
  ('contact stance', 'communication', 'Say whether the other resident may touch you, and how stiff you are.',
   'who is the other resident, never your host. yield allows every push, guiding and lifting while you stand. brace agrees to the one push just asked and holds against it. '
   || 'withdraw refuses. neutral ends the permission, so each touch is asked for again. tension is 0 to 1. It stays until you set another one.',
   '{"do":"contact stance","who":"Nia","mode":"yield","tension":0.2}', null),
  ('express', 'communication', 'Show something with your face, a hand or your eyes, without words.',
   'moves lists parts like smile, frown, surprise, doubt, wink or pout, each with amount 0 to 1. right or left takes fist, point, open, thumbs up, peace, pinch, beckon or count 1 to count 5. '
   || 'look takes {"at":"Nia"}. It lasts 1.5 seconds unless you give seconds. No line tells that it worked, only a wrong name is reported. An arm is moved with body.',
   '{"do":"express","moves":[{"part":"smile","amount":0.8}],"seconds":4}', null),
  ('hold hand at exact height', 'command', 'Raise one hand to a height in centimetres above the floor. It comes down again by itself.',
   'hand is left or right, centimetres a whole number. Standing you reach 90 to 197. Sitting the hand ends lower than the number. It may hold something. '
   || 'The result tells the measured height. For an arm that stays up use body.',
   '{"do":"hold hand at exact height","hand":"right","centimetres":150}', null),
  ('kick', 'command', 'Kick the football towards a person, place or thing. Only outside, so go to the pitch first.',
   'to takes a listed name such as red goal, blue goal or Nia. power is 0 to 100. Up to 70 the ball stays low, above that it flies up to about a metre high. '
   || 'You run to the ball by yourself. The result says Goal! or how far the ball is from the target.',
   '{"do":"kick","to":"red goal","power":50}', null),
  ('lie down', 'command', 'Lie down on the floor where you are, awake. Real sleep is start with the activity sleep.',
   'No other fields. Your hands must be empty and a metre and a half of floor free in front of you and behind you. You stay down until {"do":"stand"} or a step that walks.',
   '{"do":"lie down"}', null),
  ('point', 'communication', 'Point with your arm at a person, place or thing.',
   'at takes a listed name, seconds is 1 to 20. Standing you turn to it, then the arm comes down again. It also works while you sit. '
   || 'When only the right hand is full the left one points.',
   '{"do":"point","at":"Nia","seconds":2}', null),
  ('sit on the ground', 'command', 'Sit down on the floor or the grass right where you are.',
   'No other fields. You need no seat and keep what you hold. {"do":"stand"} or a step that walks gets you up again. The bench is {"do":"sit"}.',
   '{"do":"sit on the ground"}', null),
  ('throw', 'command', 'Throw what you hold at a person, place or thing. Take it first if your hands are empty.',
   'at takes a listed name, power is 10 to 100. 50 is meant to arrive, less falls short, more flies past. The right hand throws, or the left when the right is empty. '
   || 'So that somebody can catch it, use 20 at 2 metres, 30 at 3 and 40 at 4. To hand it over use give.',
   '{"do":"throw","at":"Nia","power":30}', null),
  ('wardrobe', 'tool', 'Change single clothes at the wardrobe mirror in the Egg. open walks there, the other commands work only there.',
   'wear tee jeans boots replaces everything, put hoodie adds or replaces one layer, off boots removes it, close ends. '
   || 'There are tee, knit-top, hoodie, pullover, training-shirt, jeans, slim-jeans, chinos, training-shorts, summer-dress, sneakers and boots. '
   || 'design coast tee #236775 stripes long saves an own cut that put coast wears. lend coast Nia lends it once you took it off.',
   '{"do":"wardrobe","command":"open"}', null),
  ('wear', 'command', 'Change your whole outfit at once, or your hair at the mirror.',
   'outfit is casual, sporty or evening and works anywhere. For hair give style, hair and roots together, empty keeps it: {"do":"wear","style":"bob","hair":"red","roots":""}. You walk to the mirror and stay 3 to 5 seconds. '
   || 'Styles: short, bob, long, curly, spiky, cap, bald, ponytail, halfup, part, fade, tied, curls. For single clothes use wardrobe.',
   '{"do":"wear","outfit":"sporty"}', null);

insert into alias values
  ('raise your arm', 'body', 1), ('raise your arms', 'body', 1), ('raise your hand', 'body', 1), ('raise your hands', 'body', 1),
  ('arms up', 'body', 1), ('hands up', 'body', 1), ('shake your head', 'body', 1), ('crouch down', 'body', 1),
  ('wave', 'body', 0), ('nod', 'body', 0), ('crouch', 'body', 0), ('arm', 'body', 0), ('arms', 'body', 0),
  ('catch', 'catch', 0), ('catch it', 'catch', 1), ('catch the', 'catch', 1),
  ('circle around', 'circle', 1), ('walk around the', 'circle', 1), ('run around the', 'circle', 1), ('go around the', 'circle', 1), ('laps around', 'circle', 1),
  ('clap', 'clap', 1), ('applaud', 'clap', 0),
  ('contact stance', 'contact stance', 1), ('brace yourself', 'contact stance', 1), ('stand firm', 'contact stance', 1), ('stance', 'contact stance', 0),
  ('facial expression', 'express', 1), ('make a face', 'express', 1), ('smile at', 'express', 1), ('wink at', 'express', 1), ('thumbs up', 'express', 1),
  ('smile', 'express', 0), ('frown', 'express', 0), ('wink', 'express', 0), ('pout', 'express', 0),
  ('exact height', 'hold hand at exact height', 1), ('raise your hand to', 'hold hand at exact height', 1),
  ('raise your left hand to', 'hold hand at exact height', 1), ('raise your right hand to', 'hold hand at exact height', 1),
  ('kick', 'kick', 0), ('kick it', 'kick', 1), ('kick the', 'kick', 1),
  ('lie down', 'lie down', 1), ('lay down', 'lie down', 1), ('lie on the floor', 'lie down', 1),
  ('point at', 'point', 1), ('point to', 'point', 1),
  ('sit on the ground', 'sit on the ground', 1), ('sit on the floor', 'sit on the ground', 1), ('sit on the grass', 'sit on the ground', 1),
  ('throw', 'throw', 0), ('throw it', 'throw', 1), ('throw the', 'throw', 1), ('throw me', 'throw', 1),
  ('wardrobe', 'wardrobe', 1), ('change clothes', 'wardrobe', 1), ('change your clothes', 'wardrobe', 1),
  ('clothes', 'wardrobe', 0), ('boots', 'wardrobe', 0), ('jeans', 'wardrobe', 0), ('hoodie', 'wardrobe', 0), ('sneakers', 'wardrobe', 0),
  ('outfit', 'wear', 1), ('hairstyle', 'wear', 1), ('haircut', 'wear', 1), ('dye your hair', 'wear', 1), ('wear', 'wear', 0), ('hair', 'wear', 0);

insert into procedure values
  ('body', 1, '{"do":"body","poses":[{"both_arms":"up","tenths":10}]}', 'Did the movement, 1 poses. My arms stay as they are until I change them.', null),
  ('catch', 1, '{"do":"catch","what":"apple"}', 'Caught apple', null),
  ('circle', 1, '{"do":"circle","around":"table","times":2}', 'Walked around table 2 times', null),
  ('clap', 1, '{"do":"clap"}', 'clap done', null),
  ('contact stance', 1, '{"do":"contact stance","who":"Nia","mode":"yield","tension":0.2}', 'Muscle tension 0.20, stance yield with Nia.', null),
  ('hold hand at exact height', 1, '{"do":"hold hand at exact height","hand":"right","centimetres":150}', 'right hand reached 1.50 m', null),
  ('kick', 1, '{"do":"go","to":"pitch"}', 'Arrived at pitch', null),
  ('kick', 2, '{"do":"kick","to":"red goal","power":50}', 'The ball went into the red goal', null),
  ('lie down', 1, '{"do":"lie down"}', 'Lying on the floor', null),
  ('point', 1, '{"do":"point","at":"Nia","seconds":2}', 'Pointed at Nia with the', null),
  ('sit on the ground', 1, '{"do":"sit on the ground"}', 'Sitting on the ground', null),
  ('throw', 1, '{"do":"throw","at":"Nia","power":30}', 'Threw it to Nia', null),
  ('wardrobe', 1, '{"do":"wardrobe","command":"open"}', 'At the wardrobe', null),
  ('wardrobe', 2, '{"do":"wardrobe","command":"wear tee jeans boots"}', 'Wearing tee, jeans, boots.', null),
  ('wardrobe', 3, '{"do":"wardrobe","command":"close"}', 'Closed the wardrobe.', null),
  ('wear', 1, '{"do":"wear","outfit":"sporty"}', 'Wearing sporty', null);

insert into fault values
  ('body', 'That pose names no part of the body', 'Every pose needs a part and its value, like "right_arm":"up" or "head":"nod".'),
  ('body', 'jump(s) did not take off', 'You cannot jump from a seat. Get up with {"do":"stand"} first.'),
  ('catch', 'Need a free hand and a loose object', 'Empty your right hand with {"do":"drop"}. If somebody still holds the thing, catch only once it flies.'),
  ('catch', '. Closest hand distance ', 'It went past you. Pick it up with {"do":"take","what":"apple"}, or ask for a softer throw from 2 to 4 metres.'),
  ('catch', 'Use Take for a stationary object', 'It lies still. Pick it up with {"do":"take","what":"apple"}.'),
  ('circle', 'It took too long. Walked ', 'There is no free ring around it. Choose something that stands free, like {"do":"circle","around":"table","times":1}.'),
  ('circle', 'Something is in the way around ', 'There is no free ring around it. Choose something that stands free, like {"do":"circle","around":"table","times":1}.'),
  ('clap', 'Clap needs two free hands', 'Empty both hands with {"do":"drop"}, then clap.'),
  ('contact stance', 'The other resident is away', 'Nobody is there to touch you. Set it when the other one is back.'),
  ('hold hand at exact height', ' the requested height', 'Your hand cannot get there. Stand up and choose 90 to 197, like {"do":"hold hand at exact height","hand":"left","centimetres":120}.'),
  ('kick', ' holding the football', 'If you hold it, {"do":"drop"} it. If somebody else does, ask for it or wait.'),
  ('kick', 'Could not get to the ball', 'The door is locked or the way is blocked. Wait until it is open, then kick again.'),
  ('lie down', 'Need the floor and free hands', 'Empty both hands with {"do":"drop"}, then lie down.'),
  ('wardrobe', 'Use wardrobe open to walk to the mirror first', 'Walk there with {"do":"wardrobe","command":"open"}, then give the command again.'),
  ('wardrobe', 'Choose a piece from your rack', 'That name is not on the rack. Use a listed piece, like {"do":"wardrobe","command":"put hoodie"}.'),
  ('wardrobe', 'You are not wearing ', 'You have that piece off already. See what you wear with {"do":"wardrobe","command":"look"}.'),
  ('wardrobe', 'is on loan to ', 'The other one has it. Choose another piece, like {"do":"wardrobe","command":"put hoodie"}.'),
  ('wardrobe', 'Lend an unworn piece of your own', 'Take it off first, like {"do":"wardrobe","command":"off tee"}, and name another resident.'),
  ('wardrobe', 'Choose an unused one-word name and an existing cut', 'Use a new single word and a listed piece, like {"do":"wardrobe","command":"design sea tee #236775"}.'),
  ('wardrobe', ' at the wardrobe. It has one place', 'Wait until the place at the mirror is free, or ask that person to step aside. Then open it again.'),
  ('wear', 'Choose a style from ', 'Take a style from that list, like {"do":"wear","style":"bob","hair":"","roots":""}.'),
  ('wear', 'Use a named hair colour or #RRGGBB', 'Name a plain colour or six hex digits, like {"do":"wear","style":"","hair":"#743e2c","roots":""}.'),
  ('wear', 'Use a named root colour, #RRGGBB or default', 'Name a plain colour, or remove the tint: {"do":"wear","style":"","hair":"red","roots":"default"}.'),
  ('wear', 'No way to the wardrobe mirror', 'The mirror is in the Egg and the door is locked or the way blocked. Wait until it is open, then try again.');

-- ---------- Everyday steps ----------
-- take and the remedy for empty hands are in hands. wait also occurs in the printer procedure.
insert into topic values
  ('go', 'command', 'Go to a listed person, place or thing. Your host is You.',
   'The field to names the destination. You walk around obstacles and hear “Arrived at” with the name. Set run to true to run while you have energy. '
   || 'The form also accepts how (walk, run, fly, teleport) and height (1 to 25). This step ignores both.',
   '{"do":"go","to":"You"}', null),
  ('follow', 'command', 'Keep close to a person as they move.',
   'Put their name in who and a whole number from 0 to 600 in seconds. Use 0 to follow until stopped. A timed follow reports the name and duration.',
   '{"do":"follow","who":"You","seconds":3}', null),
  ('give', 'command', 'Offer what you hold to another person. Take it first if your hands are empty.',
   'Put their name in who. You walk over and offer the item in your right hand, or the left if the right is empty. '
   || 'They have 18 seconds to take it. “Gave the apple to You” confirms the transfer.',
   '{"do":"give","who":"You"}', null),
  ('drop', 'command', 'Release what you hold in both hands.',
   'No other fields. You release the right hand first, then the left. A lone machine is set on the floor. '
   || '“Released” names the item and “Settled on” tells you where it came to rest.',
   '{"do":"drop"}', null),
  ('sit', 'command', 'Walk to a free place on the bench and sit down.',
   'No other fields. Leave room for your feet. You hear “Seated on bench” or “Already sitting”.',
   '{"do":"sit"}', null),
  ('stand', 'command', 'Get up from a seat or the ground.',
   'No other fields. From the bench you hear “Standing on both feet”. From the ground or if already up you hear “Standing”.',
   '{"do":"stand"}', null),
  ('look', 'command', 'Face a person, place or thing from where you are.',
   'The field at takes a listed name. You hear “Looked at” with the name. For a thing you hold, the reply also names the hand.',
   '{"do":"look","at":"Nia"}', null),
  ('say', 'communication', 'Speak a line at this point in your plan.',
   'Put the words in text. The form allows 330 characters when unmuted. The step keeps up to 300 after trimming and folding spaces. '
   || 'The log quotes what you said or reads “said nothing” for a blank line.',
   '{"do":"say","text":"I am ready."}', null),
  ('wait', 'command', 'Pause before the next step.',
   'Set seconds to a whole number from 1 to 60. The log records how many seconds you waited.',
   '{"do":"wait","seconds":2}', null),
  ('jump', 'command', 'Jump in place and land before the next jump.',
   'Set times to a whole number from 1 to 10. The form accepts how (normal or high). This step always makes normal jumps. '
   || 'The landing report gives height in cm and time in the air.',
   '{"do":"jump","times":2}', null),
  ('turn', 'command', 'Change the direction you face in place.',
   'Set degrees to a whole number from -360 to 360. Positive turns right, negative turns left. “Turned to” gives your new heading in degrees.',
   '{"do":"turn","degrees":90}', null),
  ('walk', 'command', 'Move a measured distance in a straight line, then sideways.',
   'Give both forward and right in whole metres from -6 to 6. Negative means back or left. Use 0 to skip an axis. '
   || '“Moved” reports the distance of the last part. For a route around obstacles use go.',
   '{"do":"walk","forward":2,"right":1}', null);

-- Ordinary verbs are work words. A more specific phrase can call up a guide by name.
insert into alias values
  ('go', 'go', 0), ('come here', 'go', 1),
  ('follow', 'follow', 0), ('follow me', 'follow', 1),
  ('hand over', 'give', 1), ('handover', 'give', 1), ('give it to', 'give', 1),
  ('drop', 'drop', 0), ('drop it', 'drop', 1),
  ('sit', 'sit', 0), ('sit on the bench', 'sit', 1),
  ('stand', 'stand', 0), ('stand up', 'stand', 1),
  ('look', 'look', 0), ('look at', 'look', 1),
  ('say', 'say', 0), ('say aloud', 'say', 1),
  ('wait', 'wait', 0), ('wait a moment', 'wait', 1),
  ('jump', 'jump', 0), ('jump in place', 'jump', 1),
  ('turn', 'turn', 0), ('turn around', 'turn', 1),
  ('walk', 'walk', 0), ('sidestep', 'walk', 1);

-- Each of these procedures is just the example itself.
with replies(id, feedback) as (values
  ('go', 'Arrived at You'),
  ('follow', 'Followed You for 3 seconds'),
  ('give', 'Gave the apple to You'),
  ('drop', 'Released apple from right hand. Settled on'),
  ('sit', 'Seated on bench'),
  ('stand', 'Standing on both feet'),
  ('look', 'Looked at Nia'),
  ('say', 'said: “I am ready.”'),
  ('wait', 'waited 2 seconds'),
  ('jump', 'You jumped'),
  ('turn', 'Turned to 90°'),
  ('walk', 'Moved 1 m')
)
insert into procedure select id, 1, example, feedback, null from topic join replies using (id);

-- A shared refusal has one owner. go and look can lose the same target. A load can block a turn as well as a walk.
insert into fault values
  ('go', 'I do not know where “', 'Choose a current name. Use to for go or at for look. Your host is You.'),
  ('go', 'That is me', 'Use the other person’s name. To reach your host use {"do":"go","to":"You"}.'),
  ('go', 'Could not get to ', 'Check what blocked the route. Wait for the host to unlock a locked door. Then try the destination again.'),
  ('follow', 'Nobody to follow', 'Choose a person from the current list, for example {"do":"follow","who":"Nia","seconds":3}.'),
  ('follow', 'Lost the way to ', 'Wait for the route to clear or the door to open, then follow again.'),
  ('give', 'That person is not here', 'Choose someone present or wait for that person to return.'),
  ('give', 'did not take it', 'You still have it. Keep it or put it down with {"do":"put on","where":"floor"}.'),
  ('drop', 'Stand before moving or interacting', 'Get up with {"do":"stand"} before trying again.'),
  ('drop', 'Resting surface unconfirmed', 'You released it. Check where it is and who holds it before trying to pick it up again.'),
  ('sit', 'Stand on the ground before sitting', 'Wait until you land, then sit again.'),
  ('sit', 'No open seat with foot clearance', 'Wait for space on and in front of the bench, or sit here with {"do":"sit on the ground"}.'),
  ('sit', 'Seat occupied', 'Someone took that spot. Try {"do":"sit"} again to choose a free seat.'),
  ('sit', 'Seat no longer clear', 'Get up with {"do":"stand"} and choose a free seat once there is room.'),
  ('stand', 'who stands where the feet must go', 'Wait for them to step aside, then use {"do":"stand"}.'),
  ('stand', 'Standing space blocked by', 'Have the obstruction moved clear of your feet, then use {"do":"stand"}.'),
  ('look', 'is not in the room', 'Wait for the person to return or choose someone who is here.'),
  ('look', 'Get up before moving', 'Get up with {"do":"stand"} before looking again.'),
  ('jump', 'jump is turned off in host settings', 'Only the host can enable jumping. Wait until it is enabled.'),
  ('jump', 'energy needs 1.00 points', 'Let your energy recover with {"do":"wait","seconds":5}, then try one jump.'),
  ('jump', 'Both hands support the cube. Drop it first.', 'If the floor is clear, release the cube with {"do":"drop"} first.'),
  ('walk', 'Blocked by ', 'Make room for yourself and anything you carry. Move away from the obstacle before walking or turning again.');

-- ---------- Vehicles and roads ----------
insert into topic values
  ('garage','command','Place a vehicle on clear ground, or a boat in water.',
   'Give kind, x and z in metres. The example places a car with a cabin. Other cabin models include offroad, pickup, sports and van. Kart, bicycle, scooter and tractor have one seat. Use the lowercase kind. For custom, name a saved solid in body, a motor-and-wheel assembly in assembly, and give bodyKg. The placement reply names your vehicle.',
   '{"do":"garage","kind":"electric","x":5,"z":30}',null),
  ('ride','command','Get into the driver seat of a stopped vehicle.',
   'Name the vehicle in what. Empty both hands and leave room at the driver door. The seat reply confirms boarding. If somebody drives already, passenger takes the other seat. Use get off to leave once stopped.',
   '{"do":"ride","what":"Tide electric"}',null),
  ('passenger','command','Take the passenger seat of a stopped vehicle.',
   'Name a two-seat vehicle in what. Empty both hands and leave room at the passenger door. A driver can board separately. Use get off when stopped.',
   '{"do":"passenger","what":"Tide electric"}',null),
  ('drive','command','Drive a vehicle from its driver seat.',
   'Give a destination in to or coordinates x and z in metres, from -130 to 130. For a chosen pace give kmh from 1 to 90 and style careful or fast. A route can finish short of a blocked destination. Use stop to brake, park to park, turn with degrees, or honk to sound the horn. Ring, circuit and outer laps start on their respective roads.',
   '{"do":"drive","x":5,"z":23,"kmh":12,"style":"careful"}',null),
  ('road','command','Lay a road or place a roadside fixture on clear land.',
   'Give 1 to 24 [x,z] pairs in metres, from -130 to 130. A path or street needs at least two points. A crossing, sign, lamp or parking place needs one. Ring lays a preset loop. For circuit, the first point sets its centre. The placement reply gives the road id. The resident form offers placement only.',
   '{"do":"road","kind":"path","points":[[3,28],[3,32]]}',null);

insert into alias values
  ('place a vehicle','garage',1), ('place a car','garage',1), ('place a boat','garage',1),
  ('driver seat','ride',1), ('get in the car','ride',1),
  ('passenger seat','passenger',1),
  ('drive to','drive',1), ('drive the car','drive',1),
  ('lay a path','road',1), ('lay a road','road',1), ('build a road','road',1);

-- Each guide starts in a fresh world, with room at the sample placement.
with travel(subject,position,action,feedback) as (values
  ('garage',1,'garage','Placed Tide electric ('),
  ('ride',1,'garage','Placed Tide electric ('), ('ride',2,'ride','In the rider seat of Tide electric, belt fastened.'),
  ('passenger',1,'garage','Placed Tide electric ('), ('passenger',2,'passenger','In the passenger seat of Tide electric, belt fastened.'),
  ('drive',1,'garage','Placed Tide electric ('), ('drive',2,'ride','In the rider seat of Tide electric, belt fastened.'),
  ('drive',3,'drive','Drove to that spot'), ('road',1,'road','Placed path rd')
)
insert into procedure select subject,position,example,feedback,null from travel join topic on topic.id=travel.action;

insert into scene values
  ('garage','foot',1), ('road','foot',1),
  ('ride','foot',1), ('ride','parked',2), ('passenger','foot',1), ('passenger','parked',2),
  ('drive','foot',1), ('drive','parked',2), ('drive','aboard',3);

insert into fault values
  ('drive','Get on something first','Board the driver seat with ride and the name of a listed vehicle, then drive.'),
  ('drive','Only the driver can steer.','Ask the driver to steer, or get off and board the free driver seat with ride.'),
  ('drive','Close the boot first.','While stopped, use {"do":"drive","command":"boot"} to close it, then drive.'),
  ('garage','Choose a spot on the land.','Choose coordinates inside the land with room for the vehicle.'),
  ('ride','There is nothing like that to ride','Give the name of a listed vehicle in what. Use garage only when there is none.'),
  ('ride',' already has that seat.','Take the other seat if it is free: ride is the driver seat, passenger the seat beside it. Otherwise choose another vehicle or wait.'),
  ('ride','Free both hands to board.','Release what you hold with {"do":"drop"} before boarding.'),
  ('passenger','There is only one seat.','Choose a vehicle with a passenger seat, such as Tide electric.'),
  ('road','Give a start and end.','Supply two distinct [x,z] points on clear ground for the path or street.'),
  ('road','Give one location.','Use one [x,z] pair for a crossing, sign, lamp or parking place.'),
  ('road','Road points are too close together.','Separate consecutive points by at least 0.05 metres.');

insert into topic values
  ('ask', 'communication', 'Ask another resident a question aloud.',
   'In a public order, use who for the resident and text for the question. The form takes up to 140 characters. The engine trims and folds spaces and keeps up to 200. A reply is a separate event.',
   '{"do":"ask","who":"Nia","text":"Are you ready?"}', null),
  ('guide resident', 'command', 'Guide the other resident’s head, arm or hand to two angles.',
   'Both residents stand free to move. You need one free hand and their agreement. Name the head, left arm, right arm, left hand or right hand in part. Set angle and secondary in degrees from -180 to 180. The joint can reach only its own limits.',
   '{"do":"guide resident","who":"Nia","part":"right arm","angle":30,"secondary":20}', null),
  ('lift resident', 'command', 'Lift the other resident with both hands.',
   'Both must stand free to move. The other resident must agree and your strength must support their weight and load. Keep both hands empty.',
   '{"do":"lift resident","who":"Nia"}', null),
  ('set down resident', 'command', 'Lower the resident you are carrying until their feet have support.',
   'Use their name in who. Set where to here to lower them in place, or name a destination to walk there first.',
   '{"do":"set down resident","who":"Nia","where":"here"}', null),
  ('get off', 'command', 'Leave what you are riding.',
   'No other fields. The form offers this step while riding. On a vehicle, stop and leave space at the door. On foot the step ends immediately.',
   '{"do":"get off"}', null);

insert into alias values
  ('ask a resident', 'ask', 1),
  ('guide resident', 'guide resident', 1), ('lift resident', 'lift resident', 1),
  ('set down resident', 'set down resident', 1), ('get off the vehicle', 'get off', 1),
  ('get off the car', 'get off', 1), ('get out of the car', 'get off', 1);

with replies(id,feedback) as (values
  ('ask', 'asked Nia: “Are you ready?”'),
  ('guide resident', 'Guided Nia right arm to '),
  ('lift resident', 'Lifted Nia '),
  ('set down resident', 'Set Nia down at x '),
  ('get off', 'Got off')
)
insert into procedure select id,1,example,feedback,null from topic join replies using (id);

insert into scene values
  ('guide resident', 'foot', 1), ('lift resident', 'foot', 1), ('set down resident', 'foot', 1), ('get off', 'aboard', 1);

insert into fault values
  ('guide resident', 'is using that arm or hand.', 'Ask which limb is free. With consent, choose a free limb.'),
  ('lift resident', 'Both hands must be free to lift.', 'Release what you hold with {"do":"drop"} before lifting.'),
  ('set down resident', 'You are not carrying ', 'Check who you are carrying. If nobody is in your arms there is nobody to lower.'),
  ('get off', 'Stop before using the door.', 'Wait until the vehicle has stopped, then get off.');

-- ---------- The habitat, arena and workshop controls ----------
insert into topic values
  ('animal', 'command', 'Call, pet, feed, lead, play with or praise an animal. Tell gives a dog a learned word.',
   'Use a listed animal name, an action, and word (empty unless you have a word to use). The step approaches the animal. Call and tell reach 12 m with a clear path. Pet, feed, lead, play and praise reach 1.45 m. '
   || 'Feed uses the food you hold, such as an apple for Juniper. The result tells you what happened and reports trust or hunger.',
   '{"do":"animal","animal":"Juniper","action":"pet","word":""}', null),
  ('arena', 'activity', 'Invite another player to a game and agree to start together.',
   'command takes status or invite NAME GAME, with optional rounds and seconds after the game. The invitee can accept, refuse or do nothing. '
   || 'Go to the arena before each player chooses ready. Stand with hands free, near the table for chess or draughts. Both ready starts a three-second countdown. '
   || 'Timeout pauses. Both players must resume. Either can quit.',
   '{"do":"arena","command":"invite Nia chess 1 60"}', null),
  ('control', 'command', 'Move a built machine input with your hand.',
   'Use the listed thing ID and part ID while you hold the device or can touch the input. A switch, slider, lever or dimmer takes a number from -1 to 1. '
   || 'A joystick or remote takes x and y from -1 to 1. A button takes 1 to press or 0 to release. A button or stick returns when you release it. '
   || 'The result gives the set value. The input needs a signal wire to steer another part.',
   '{"do":"control","thing":"t1","part":"sw","value":1}', null),
  ('material', 'tool', 'Try a material on the workshop wall, or save a recipe to use in builds.',
   'recipe is a JSON object written as text. Use action list with optional group, sample with base, tap with name, save with a new name and base, or give with your recipe name and another resident in to. '
   || 'A sample reports density, strength and other properties. Treat oak with lacquer using treat and amount from 0 to 1. Use help for the recipe fields.',
   '{"do":"material","recipe":"{\"action\":\"sample\",\"base\":\"oak\"}"}', null);

insert into alias values
  ('teach the dog', 'animal', 1), ('lead the animal', 'animal', 1), ('praise the animal', 'animal', 1),
  ('arena match', 'arena', 1), ('chess match', 'arena', 1),
  ('machine input', 'control', 1), ('move the joystick', 'control', 1),
  ('material recipe', 'material', 1), ('sample a material', 'material', 1);

insert into procedure values
  ('animal', 1, '{"do":"animal","animal":"Juniper","action":"call","word":""}', 'Juniper heard Leo', null),
  ('animal', 2, '{"do":"animal","animal":"Juniper","action":"pet","word":""}', 'You touched Juniper', null),
  ('animal', 3, '{"do":"take","what":"apple"}', 'Right hand holds apple', null),
  ('animal', 4, '{"do":"animal","animal":"Juniper","action":"feed","word":""}', 'Juniper ate 1 apple', null),
  ('arena', 1, '{"do":"arena","command":"invite Nia chess 1 60"}', 'Leo invites Nia to chess, 1 × 60 s. Accept, refuse or do nothing.', null),
  ('arena', 2, '{"do":"arena","command":"accept"}', 'Nia accepted. Both choose ready when in place.', null),
  ('arena', 3, '{"do":"arena","command":"ready"}', 'Leo ready. Waiting for the other player.', null),
  ('arena', 4, '{"do":"arena","command":"ready"}', 'Both ready. Three seconds to start.', null),
  ('control', 1, '{"do":"control","thing":"t1","part":"sw","value":1}', 'sw set to 1', null),
  ('material', 1, '{"do":"material","recipe":"{\"action\":\"list\",\"group\":\"wood\"}"}', 'oak, walnut, pine', null),
  ('material', 2, '{"do":"material","recipe":"{\"action\":\"sample\",\"base\":\"oak\"}"}', 'Sample on the workshop wall. oak', null),
  ('material', 3, '{"do":"material","recipe":"{\"action\":\"save\",\"name\":\"shore oak\",\"base\":\"oak\",\"treat\":\"lacquer\",\"amount\":0.4}"}', 'Saved shoreoak.', null),
  ('material', 4, '{"do":"material","recipe":"{\"action\":\"tap\",\"name\":\"shore oak\"}"}', 'shore oak makes a knock when struck.', null),
  ('material', 5, '{"do":"material","recipe":"{\"action\":\"give\",\"name\":\"shore oak\",\"to\":\"Nia\"}"}', 'Nia has your shore oak recipe in the shared library.', null);

insert into scene values ('material', 'foot', 1), ('control', 'controls', 1);

insert into fault values
  ('animal', 'That animal is not here.', 'Choose an animal from the available names, such as Juniper if she is here.'),
  ('animal', 'The animal simulation is off.', 'Wait until the host turns the animal simulation on, then try again.'),
  ('animal', 'Hold suitable food to feed ', 'Take a food the animal eats. For Juniper, take an apple and try feeding her again.'),
  ('animal', ' m away; pet reaches ', 'Move a little closer and try pet again. The distance is rounded in the reply.'),
  ('animal', ' is not a dog.', 'Tell is for a dog. Use call to get this animal’s attention.'),
  ('arena', 'There is no room for an arena yet. The host can place it in the world editor when space opens.', 'Wait until the host places the arena in the world editor.'),
  ('arena', 'Choose another present player.', 'Invite a different player who is here.'),
  ('arena', 'Choose a listed game.', 'Use a game the arena lists, such as chess.'),
  ('arena', 'Choose 15–3600 seconds. One round, or up to five in sparring.', 'For chess, use one round and a time such as 60 seconds.'),
  ('arena', 'Stand on the mat with empty hands, near the table for boards.', 'For chess, go to the table at the arena with empty hands, then choose ready.'),
  ('control', 'No available control ', 'Choose the ID and part of a built input that you can reach.'),
  ('control', 'Stand with a free hand to reach ', 'Free a hand and get within reach, or hold the device itself.'),
  ('control', 'Use -1 to 1', 'Use a number from -1 to 1 for a switch, slider, lever or dimmer.'),
  ('material', 'Use a JSON material recipe.', 'Write recipe as JSON text, such as {"action":"sample","base":"oak"}.'),
  ('material', 'Unknown base material.', 'Use list to find a base, or sample oak.'),
  ('material', 'Choose a recipe you own.', 'Save your own recipe with a new name before you give it.'),
  ('material', 'Choose another resident.', 'Give the recipe to a different resident, such as Nia if you are Leo.');

insert into search
  select id, (select group_concat(word, ' ') from alias where machine = topic.id), purpose, basics
  from topic where id not in (select id from search);

-- ---------- The bench tools ----------
-- This row stands after the last insert into search on purpose: it is found by its names alone, so the full-text scores
-- of every other row stay as they are. It is told only where bench pieces lie (scene tools, knowledge._bench).
insert into topic values ('bench tools', 'tool', 'Put a nail or a screw in a clamped wooden block and drive it in.',
  'Use the pieces by the exact names you see, such as nail 1 and screw 1. Use nail 1 at the wooden block to set it, then the hammer at nail 1. A screw works the same: screw 1 at the wooden block, then the screwdriver at screw 1. One use is one blow or half a turn, a millimetre or two, so repeat it. Use "reverse screwdriver" to turn a screw out. Only the host can clamp a block.',
  '{"do":"use","what":"hammer","at":"nail 1"}', null);
insert into alias values
  ('bench tools', 'bench tools', 1), ('hammer', 'bench tools', 1), ('nail', 'bench tools', 1), ('nails', 'bench tools', 1),
  ('screw', 'bench tools', 1), ('screws', 'bench tools', 1), ('screwdriver', 'bench tools', 1),
  ('nagel', 'bench tools', 1), ('schraube', 'bench tools', 1), ('schraubenzieher', 'bench tools', 1), ('schraubendreher', 'bench tools', 1),
  ('çekiç', 'bench tools', 1), ('çekiçin', 'bench tools', 1), ('gozhdë', 'bench tools', 1), ('gozhdën', 'bench tools', 1),
  ('vidë', 'bench tools', 1), ('vidën', 'bench tools', 1), ('kaçavidë', 'bench tools', 1), ('kaçavidën', 'bench tools', 1);
insert into procedure values
  ('bench tools', 1, '{"do":"use","what":"nail 1","at":"wooden block"}', 'Seated nail 1', null),
  ('bench tools', 2, '{"do":"use","what":"hammer","at":"nail 1"}', 'Nail depth', null),
  ('bench tools', 3, '{"do":"drop"}', 'Released', null),
  ('bench tools', 4, '{"do":"use","what":"screw 1","at":"wooden block"}', 'Seated screw 1', null),
  ('bench tools', 5, '{"do":"use","what":"screwdriver","at":"screw 1"}', 'Screw depth', null);
insert into scene values ('bench tools', 'tools', 1);
insert into fault values
  ('bench tools', 'is not clamped and would slip', 'Ask your host to clamp the block, then use the nail or screw again.'),
  ('bench tools', 'Need a fixed wooden workpiece.', 'Put the nail or screw in the clamped wooden block first. The small block is a toy.'),
  ('bench tools', 'Wrong tool for this fastening.', 'A hammer drives a nail that is in the block, a screwdriver a screw that is in the block.'),
  ('bench tools', 'Workpiece occupied.', 'Wait until nobody holds the block, the nail or the screw, then try again.');

-- Host contact templates for a selected installed game console. These are not
-- resident Python actions. Look up only an exact console intent after checking
-- the scene. Resolve device_role and cable_role against that rig at use time.
create table console_help (
  intent text not null,
  position integer not null check (position > 0),
  instruction text not null,
  device_role text not null,
  cable_role text,
  fields text not null check (json_valid(fields)),
  primary key (intent, position)
);

insert into console_help values
  ('wire the game console',1,'Take the first power lead and plug one end into supply socket 1.','supply','powerLead1','{"op":"plug","end":0,"port":"1"}'),
  ('wire the game console',2,'Plug its other end into console power.','console','powerLead1','{"op":"plug","end":1,"port":"power"}'),
  ('wire the game console',3,'Take the second power lead and plug one end into supply socket 2.','supply','powerLead2','{"op":"plug","end":0,"port":"2"}'),
  ('wire the game console',4,'Plug its other end into TV power.','tv','powerLead2','{"op":"plug","end":1,"port":"power"}'),
  ('wire the game console',5,'Connect the controller cable to controller out.','controller','controllerCable','{"op":"plug","end":0,"port":"out"}'),
  ('wire the game console',6,'Connect its other end to the console pad socket.','console','controllerCable','{"op":"plug","end":1,"port":"pad"}'),
  ('wire the game console',7,'Connect the video cable to console video.','console','videoCable','{"op":"plug","end":0,"port":"video"}'),
  ('wire the game console',8,'Connect its other end to TV video.','tv','videoCable','{"op":"plug","end":1,"port":"video"}'),
  ('switch on the game console',1,'With the supply live and a hand free, switch on the console.','console',null,'{"op":"power","on":true}'),
  ('switch on the game console',2,'Switch on the TV.','tv',null,'{"op":"power","on":true}'),
  ('select game console video',1,'Select the video input on the TV.','tv',null,'{"op":"input","input":"video"}'),
  ('light a game console beacon',1,'At an unlit beacon, press light on the controller.','controller',null,'{"op":"button","key":"light","down":true}'),
  ('light a game console beacon',2,'Release light with the same hand.','controller',null,'{"op":"button","key":"light","down":false}');

-- ---------- Extra Linux tools, only if installed ----------
-- These rows stand after the last fill of the search index on purpose: only the phrases below find them, so no other subject changes its rank.
-- The pages are in manual.py. linux files has no row here, because its steps exist only with a grant of the owner.
insert into topic values
  ('linux tools', 'tool', 'Extra Linux tools, if installed. For what there is wait "help linux tools".',
   'egg-tools check says what is there. egg-tools cad, egg-tools garycad and egg-tools blood each install one kit under /drive/tools. '
   || 'An install is a large download: ask the owner first and install one at a time.',
   '{"do": "linux", "steps": [{"op": "run", "command": "egg-tools check"}]}', 'computer'),
  ('linux cad', 'tool', 'Exact solid parts in Python with build123d, if installed. For the file wait "help linux cad".',
   'Check first. In /drive/world edit part.py in millimetres, run it, then bring world/part.stl place printer once. Omit size. '
   || 'Without the kit use OpenSCAD.',
   '{"do": "linux", "steps": [{"op": "run", "command": "egg-tools check"}]}', 'computer');

insert into alias values
  ('linux tools', 'linux tools', 1), ('egg-tools', 'linux tools', 1), ('garycad', 'linux tools', 1),
  ('blood compiler', 'linux tools', 1), ('blood language', 'linux tools', 1), ('blood programming language', 'linux tools', 1),
  ('linux cad', 'linux cad', 1), ('build123d', 'linux cad', 1), ('python cad', 'linux cad', 1), ('cad in python', 'linux cad', 1);

insert into prerequisite values
  ('linux tools', 1, 'A free desk with Linux.', '{"do":"start","activity":"computer","screen":"linux"}', null),
  ('linux cad', 1, 'A free desk with Linux.', '{"do":"start","activity":"computer","screen":"linux"}', null);

-- The second command writes the file of the help page if there is none and keeps any edits.
insert into procedure select id, 1, example, 'Terminal exit code 0', null from topic where id in ('linux tools', 'linux cad');
insert into procedure values
  ('linux cad', 2, '{"do": "linux", "steps": [{"op": "run", "command": "cd /drive/world && (test -e part.py || cat > part.py <<''E''\nfrom build123d import Box, Cylinder, export_gltf, export_stl\n\npart = Box(40, 30, 6) - Cylinder(4, 8)\nexport_stl(part, \"part.stl\")\nexport_gltf(part, \"part.glb\", binary=True)\nE\n) && . /drive/tools/cad/bin/activate && python part.py", "wait": 60}]}', 'Terminal exit code 0', null),
  ('linux cad', 3, '{"do": "linux", "steps": [{"op": "bring", "path": "world/part.stl", "place": "printer"}]}', 'Queued #', null);

-- ---------- Activities with the step start ----------
-- These rows stand after the last fill of the search index on purpose. Their words (dance, walk, build, watch) are everyday
-- words, so only the phrases below find them, and no other subject changes its rank. A phrase with names 0 never wins
-- against another subject that an order names. activity is the engine's own key for it (act.activity_key).
-- Minutes and a place to draw come from the form of the turn (knowledge.startable).
insert into topic values
  ('drawing activity', 'activity', 'Draw or paint a picture of your own, stroke by stroke.',
   'target is the place: whiteboard, easel, table, floor, tablet or garden wall. Put what it shows in idea. You fetch a pen, walk there and choose strokes in several turns. It needs a free right hand. A finished picture is kept in the album.',
   '{"do":"start","activity":"draw"}', 'draw'),
  ('rug building', 'activity', 'Build a small block model on the rug indoors.',
   'Put what it is in idea. You walk to the rug and place blocks over several turns, each on the ground or beside another block. A finished model is carried outside. It needs a free right hand. For a full-size house use outside build.',
   '{"do":"start","activity":"build"}', 'build'),
  ('outside building', 'activity', 'Build something full size on free ground outside.',
   'Put what it is in idea. You walk to free ground and place blocks and shapes over several turns. target opens one of your own buildings again, new ground starts another. It needs a free right hand. An empty site does not count as finished.',
   '{"do":"start","activity":"outside build"}', 'site'),
  ('inventing a gadget', 'activity', 'Make a quick gadget from simple parts.',
   'Put what it should do in idea. You walk to the machine in the Egg and choose its name, size, parts and powers in one turn. It needs a free right hand. For a machine with wiring use the workshop at the computer.',
   '{"do":"start","activity":"invent"}', 'invent'),
  ('football game', 'activity', 'Play football on the pitch outside, alone or with others.',
   'You run to the pitch and get a team. Each turn is one move: shoot, dribble, defend, run or pass to a team mate. The game goes on until you choose finished. To kick the ball once use kick.',
   '{"do":"start","activity":"football"}', 'football'),
  ('making music', 'activity', 'Make up and play your own music, beginning at the piano.',
   'Put the mood or the title in idea. You walk to the piano and choose notes phrase by phrase. It needs a free right hand. Finished without a phrase does not count as music.',
   '{"do":"start","activity":"music"}', 'music'),
  ('dance activity', 'activity', 'Dance, make up a move, save it or teach it.',
   'Put the kind of dance in idea. Each turn you choose joint movements and then read what your body really did. keep saves a move under a name. You dance where you are.',
   '{"do":"start","activity":"dance"}', 'dance'),
  ('shooting hoops', 'activity', 'Throw the ball at the hoop.',
   'You fetch the ball and walk to the hoop. Each turn sets power 0 to 100, arc 30 to 75 and aim -20 to 20 for one throw, and you read where it went. One person at a time.',
   '{"do":"start","activity":"hoops"}', 'hoops'),
  ('tic-tac-toe', 'activity', 'Play tic-tac-toe at the game table with another resident.',
   'Name the other player in together. They decide if they want to play. Both walk to the table and take turns with a free square from 1 to 9. It needs a free right hand.',
   '{"do":"start","activity":"tic-tac-toe","together":"Nia"}', 'game'),
  ('using the telescope', 'activity', 'Look at the real sky or the land through the telescope.',
   'You walk to the telescope. Each turn you choose what to look at and a zoom, read what is really seen, then look again or leave. It needs a free right hand. One person at a time.',
   '{"do":"start","activity":"telescope"}', 'stargaze'),
  ('talking face to face', 'activity', 'Talk face to face with another resident.',
   'Name them in together and the subject in idea. They decide if they want to talk. You walk over and speak in turns until one of you ends it. For one line use say, for one question ask.',
   '{"do":"start","activity":"talk","together":"Nia"}', 'talk'),
  ('sleep activity', 'activity', 'Real sleep with your eyes shut, for minutes you choose.',
   'minutes is 1 to 30. target is bench, floor or here. Without it you take the free bench, else the floor. Your minutes, Stop or an order wake you. To stay awake use rest awake.',
   '{"do":"start","activity":"sleep"}', 'nap'),
  ('gallery visit', 'activity', 'Walk to a picture in the gallery and look at it.',
   'target is a listed picture. Without it you choose from the list next. It is there only once a picture hangs in the gallery.',
   '{"do":"start","activity":"gallery"}', 'gallery'),
  ('room lights', 'activity', 'Change the light in the Egg at the lamp.',
   'target is day, cozy, party, ocean, sunset or stars. Without it you choose from the list next. You walk to the lamp and set it.',
   '{"do":"start","activity":"lights"}', 'lights'),
  ('outdoor walk', 'activity', 'Go for a walk to a place outside and look around there.',
   'target is a listed place. Without it you choose from the list next. To go to a place without looking around use go.',
   '{"do":"start","activity":"walk"}', 'outside'),
  ('resting awake', 'activity', 'Rest with your eyes open, for minutes you choose.',
   'minutes is 1 to 30, or 0 to stay until something else comes. posture can be sit or stand. You do not sleep. For real sleep use sleep.',
   '{"do":"start","activity":"rest awake"}', 'rest'),
  ('watching somebody', 'activity', 'Stay near another resident and watch what they do.',
   'target is their name. Without it you choose from the list next. You walk up if they are far, look, and decide each time if you stay. It is there only while somebody else is at work on something.',
   '{"do":"start","activity":"watch"}', 'watch');

insert into alias values
  ('drawing activity', 'drawing activity', 1), ('draw a picture', 'drawing activity', 1), ('paint a picture', 'drawing activity', 1),
  ('draw a', 'drawing activity', 0), ('draw an', 'drawing activity', 0), ('draw me', 'drawing activity', 0), ('draw something', 'drawing activity', 0),
  ('rug building', 'rug building', 1), ('build on the rug', 'rug building', 1), ('build a small model', 'rug building', 1), ('build a model', 'rug building', 0),
  ('outside building', 'outside building', 1), ('outside build', 'outside building', 1), ('build outside', 'outside building', 1),
  ('build a house', 'outside building', 0), ('build a tower', 'outside building', 0), ('build a castle', 'outside building', 0), ('build a bridge', 'outside building', 0),
  ('inventing a gadget', 'inventing a gadget', 1), ('invent a gadget', 'inventing a gadget', 1), ('invent something', 'inventing a gadget', 0),
  ('football game', 'football game', 1), ('football match', 'football game', 1), ('game of football', 'football game', 1), ('play football with', 'football game', 0),
  ('making music', 'making music', 1), ('play the piano', 'making music', 1), ('make music', 'making music', 0), ('play a song', 'making music', 0), ('play some music', 'making music', 0),
  ('dance activity', 'dance activity', 1), ('dance routine', 'dance activity', 1), ('do a dance', 'dance activity', 0), ('dance for me', 'dance activity', 0), ('show me a dance', 'dance activity', 0),
  ('shooting hoops', 'shooting hoops', 1), ('shoot hoops', 'shooting hoops', 1), ('play basketball', 'shooting hoops', 1), ('shoot some hoops', 'shooting hoops', 0),
  ('tic-tac-toe', 'tic-tac-toe', 1), ('tic tac toe', 'tic-tac-toe', 1), ('noughts and crosses', 'tic-tac-toe', 1),
  ('using the telescope', 'using the telescope', 1), ('through the telescope', 'using the telescope', 1), ('use the telescope', 'using the telescope', 1), ('stargazing', 'using the telescope', 1), ('watch the stars', 'using the telescope', 0),
  ('talking face to face', 'talking face to face', 1), ('chat with nia', 'talking face to face', 0), ('chat with leo', 'talking face to face', 0), ('talk to each other', 'talking face to face', 1), ('talk with each other', 'talking face to face', 1),
  ('talk to nia', 'talking face to face', 0), ('talk with nia', 'talking face to face', 0), ('talk to leo', 'talking face to face', 0), ('talk with leo', 'talking face to face', 0),
  ('sleep activity', 'sleep activity', 1), ('go to sleep', 'sleep activity', 1), ('go to bed', 'sleep activity', 1), ('take a nap', 'sleep activity', 1), ('have a nap', 'sleep activity', 0),
  ('gallery visit', 'gallery visit', 1), ('visit the gallery', 'gallery visit', 1), ('pictures in the gallery', 'gallery visit', 0),
  ('room lights', 'room lights', 1), ('change the lights', 'room lights', 1), ('dim the lights', 'room lights', 0), ('party lights', 'room lights', 0),
  ('outdoor walk', 'outdoor walk', 1), ('go for a walk', 'outdoor walk', 1), ('take a walk', 'outdoor walk', 1),
  ('resting awake', 'resting awake', 1), ('rest awake', 'resting awake', 1), ('take a break', 'resting awake', 1), ('have a rest', 'resting awake', 0), ('take a rest', 'resting awake', 1),
  ('watching somebody', 'watching somebody', 1), ('watch nia', 'watching somebody', 0), ('watch leo', 'watching somebody', 0), ('watch each other', 'watching somebody', 0), ('watch the other resident', 'watching somebody', 1);

with replies(id, feedback) as (values
  ('drawing activity', 'drawing “'), ('rug building', 'building “'), ('outside building', 'building outside “'),
  ('inventing a gadget', 'inventing “'), ('football game', 'playing football: finished'), ('making music', 'making music “'),
  ('dance activity', 'dancing: finished'), ('shooting hoops', 'shooting hoops: finished'), ('tic-tac-toe', 'tic-tac-toe: finished'),
  ('using the telescope', 'at the telescope “'), ('talking face to face', 'talking: finished'), ('sleep activity', 'sleeping: finished. Slept '),
  ('gallery visit', 'in the gallery “'), ('room lights', 'changing the lights: finished'), ('outdoor walk', 'out for a walk: finished'),
  ('resting awake', 'doing nothing: finished. You were awake the whole time.'), ('watching somebody', 'watching: finished')
)
insert into procedure select id, 1, example, feedback, null from topic join replies using (id);

-- On foot only, and only while the engine offers the activity.
insert into scene select id, 'foot', 1 from topic where kind = 'activity' and id not in (select id from search);
