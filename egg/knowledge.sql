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
  ('hands', 'command', 'Taking, giving and putting down.',
   'Each hand holds one thing. take uses the right hand first, then the left. give and put on use the right hand first. drop empties both.',
   '{"do":"put on","where":"floor"}', null);

insert into alias values
  ('chest', 'chest', 0), ('truhe', 'chest', 0), ('kiste', 'chest', 0),
  ('hand', 'hands', 0), ('hands', 'hands', 0), ('give', 'hands', 0), ('carry', 'hands', 0);

insert into procedure values
  ('chest', 1, '{"do":"put in chest","what":"oak plank","count":4}', 'Put 4 oak plank into the chest', null),
  ('chest', 2, '{"do":"take from chest","what":"oak plank","count":4}', 'Took 4 oak plank out of the chest', null),
  ('hands', 1, '{"do":"take","what":"apple"}', 'holds apple', 'My hands are empty'),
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
