-- What a resident needs to know to work a machine. The engine decides what happens; these rows only
-- say how to ask it. tests/knowledge.test.mjs runs every example against the real rules.
--
-- To teach another machine: add rows to machine, alias, operation, argument, uses and fault, let agent.js
-- report it in stations and let its engine file carry out the operations. No Python changes are needed.

create table machine (
  id text primary key,
  place text not null,             -- the name the engine walks to
  purpose text not null,           -- one line for a model with little room
  basics text not null             -- what somebody who knows the machine would say first
);

create table alias (
  word text primary key,           -- lower case
  machine text not null references machine,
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
  machine text not null references machine,
  says text not null,              -- part of the engine's own sentence
  remedy text not null,
  primary key (machine, says)
);

-- ---------- The printer ----------
insert into machine values ('printer', 'fabricator',
  'Prints blocks, parts, drawings, gadgets and saved solids. The print lies on its tray until taken.',
  'It prints by itself while you do something else. One finished print lies on the tray and the next job waits until it is taken. '
  || 'Blocks go into your bag, everything else into a free hand. A plain block costs 4 units, a working part 7. The spools hold 240 units.');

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
