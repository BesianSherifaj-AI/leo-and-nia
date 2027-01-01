// Egg indicator case: outer 60 x 40 x 20 mm, wall 2 mm, open top, one 6 mm switch hole off centre, four M3 standoffs.
$fn = 24;
difference() {
  cube([60, 40, 20]);
  translate([2, 2, 2]) cube([56, 36, 20]);
  translate([45, -1, 12]) rotate([-90, 0, 0]) cylinder(d = 6, h = 4);
}
for (p = [[6, 6], [54, 6], [6, 34], [54, 34]])
  translate([p[0], p[1], 2]) difference() { cylinder(d = 6, h = 5); cylinder(d = 2.6, h = 6); }
