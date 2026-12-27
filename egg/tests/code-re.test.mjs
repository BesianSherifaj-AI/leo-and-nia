import test from 'node:test'
import assert from 'node:assert/strict'
import {compile,createRun} from '../web/code.js'

function start(source,limits) {
  const c=compile('import re\n'+source)
  assert.equal(c.ok,true,c.message+' at '+c.line)
  let text=''
  const run=createRun(c.program,{print:s=>{text+=s},limits})
  return {run,get output(){ return text }}
}
function output(source) {
  const state=start(source)
  assert.equal(state.run.step(200000),'done',state.run.error?.message)
  return state.output
}
function failure(source,message,limits) {
  const {run}=start(source,limits)
  assert.equal(run.step(200000),'error')
  assert.match(run.error.message,message)
}

test('resident examples for finding, validating, replacing and splitting text',()=>{
  assert.equal(output(String.raw`
print(re.findall(r"\d+","a1b22"),re.sub("a","b","banana"))
text = "Blue sky, BLUE sea!"
print(re.findall(r"[a-z]+",text.lower()))
line = "Ann   Lee\t   23"
print(re.sub(r"\s+"," ",line))
for code in ["AB-123","A-456","XY-004"]:
    m = re.fullmatch(r"([A-Z]{2})-(\d{3})",code)
    if m:
        print(m.group(1),int(m.group(2)))
print(re.split(r"[,;]\s*","mint, lime; tea, cocoa"))`),
    "['1', '22'] bbnbnb\n['blue', 'sky', 'blue', 'sea']\nAnn Lee 23\nAB 123\nXY 4\n['mint', 'lime', 'tea', 'cocoa']\n")
})

test('patterns, captures, rollback, group defaults and code point positions',()=>{
  assert.equal(output(String.raw`
p=re.compile(r"(?P<word>[a-z]+)(?:-(\d+))?",re.I)
m=p.search("🌻Red-7 blue",1,6)
print(m.group(),m.group("word",2),m[1],m.start(),m.end(),m.span(2))
print(p.match("blue").groups("-"),m.groupdict(),re.compile(p) is p)
print(re.findall(p,"🌻Red-7 blue"))
print(re.fullmatch(r"((ab)|a)b","ab").groups())
print([m.span() for m in p.finditer("🌻Red-7 blue")])`),
    "Red-7 ('Red', '7') Red 1 6 (5, 6)\n('blue', '-') {'word': 'Red'} True\n[('Red', '7'), ('blue', '')]\n('a', None)\n[(1, 6), (7, 11)]\n")
})

test('flags, boundaries, classes, empty alternatives and lazy repetition',()=>{
  assert.equal(output(String.raw`
print(re.findall(r"^\w+\b","a_2!\néclair!",flags=re.M))
print(re.findall(r"(?i)[^a-z]+","BLUE-44sky!"))
print(re.match("a.b","a\nb",re.S).group() == "a\nb")
print(re.search(r"\A\w+\Z","ёж",re.A),re.fullmatch("x|xy","xy").group())
print(re.findall(".*?","ab"),re.findall("a{1,2}?","aaa"))
print(re.split(r"([,;])\s*","a, b;c",maxsplit=1))
print(re.findall(r"(?:a?)*","ab"))`),
    "['a_2', 'éclair']\n['-44', '!']\nTrue\nNone xy\n['', 'a', '', 'b', ''] ['a', 'a', 'a']\n['a', ',', 'b;c']\n['a', '', '']\n")
})

test('templates, callable replacements, escaped punctuation and keyword arguments',()=>{
  assert.equal(output(String.raw`
p=re.compile(r"(?P<name>\w+):(\d+)")
print(p.subn(r"\2=\g<name>","a:1 b:2",count=1))
print(re.sub(pattern=r"\w+",repl=lambda m:m[0].upper(),string="ab cd"))
print(re.fullmatch(re.escape("a [b].*+?#"),"a [b].*+?#").group())
print(re.sub("x*","-","abxd"))`),
    "('1=a b:2', 1)\nAB CD\na [b].*+?#\n-a-b--d-\n")
})

test('long greedy runs backtrack without one stack entry per character',()=>{
  assert.equal(output(String.raw`
print(re.fullmatch(r"(\w+)abc","x"*25000+"abc").span(1))
print(re.fullmatch("a{3,5}ab","aaab"))`),"(0, 25000)\nNone\n")
})

test('bounded cooperative search, invalid patterns, unsupported features and output limits',()=>{
  const {run}=start('re.search("(a+)+$", "a"*60+"!")')
  assert.equal(run.step(300),'running')
  assert.equal(run.step(100000),'error')
  assert.match(run.error.message,/regular expression exceeds work limit/)
  failure('re.compile("("*50 + ")"*50)',/This computer's Python cannot do .* yet/)
  failure('re.search("(?=a)", "a")',/This computer's Python cannot do .* yet/)
  failure('re.compile("[z-a]")',/ValueError/)
  failure('re.compile("a{4,2}")',/ValueError/)
  failure('re.findall(".", "abcd")',/MemoryError/,{collection:3})
  failure('re.sub("a","1234","aaaa")',/MemoryError/,{string:10})
})
