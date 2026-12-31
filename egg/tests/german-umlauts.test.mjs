import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {test} from 'node:test'

const german=JSON.parse(await readFile(new URL('../web/lang/de.json',import.meta.url),'utf8'))
const texts=Object.values(german).flatMap(value=>typeof value==='string'?[value]:Object.values(value))
const words=text=>text.replace(/\{\w+\}/g,' ').match(/\p{L}+/gu)||[]

// Words where a, o or u is really followed by e. Anything else spelled ae, oe or ue
// stands for ä, ö or ü and belongs in the dictionary with the real letter.
const realWord=/^(zuerst|value|values|duett\w*|israel\w*|michael|raphael|aero\w*|poesie|poet\w*|koexist\w*|oboe\w*|statue\w*|revue\w*|genuesisch|pirouette\w*|silhouette\w*|menuett\w*|true|blue|queue|does|goes|shoes|toe)$/i
// aktuell, manuell, Quelle, neue, Feuer, bauen, Dauer: the e is a letter of its own there.
const realPart=/uell|[aeq]ue/gi
const asciiUmlaut=word=>!realWord.test(word)&&/ae|oe|ue/i.test(word.replace(realPart,'-'))
// ss after a long vowel or diphthong where German writes ß.
const asciiSharpS=/^(strasse\w*|gross\w*|grösse\w*|groesse\w*|heiss\w*|weiss\w*|schliess\w*|fuss\w*|füsse\w*|draussen|ausser\w*|äusser\w*|mässig\w*|\w+mässig\w*|gruss\w*|grüsse\w*|spass\w*|süss\w*|stoss\w*|fliess\w*|giess\w*|geniess\w*|schiess\w*|reiss\w*|beiss\w*|dreissig\w*|blosse?\w*|sosse\w*)$/i

test('the German dictionary writes ä, ö, ü and ß instead of ae, oe, ue and ss',()=>{
  const found=[]
  for(const text of texts)for(const word of words(text))if(asciiUmlaut(word)||asciiSharpS.test(word))found.push(`${word} in “${text.slice(0,60)}”`)
  assert.deepEqual(found,[])
})

test('the German umlaut guard catches the common ASCII spellings and leaves real words alone',()=>{
  for(const word of 'Waehle Loeschen oeffnen Oeffnen fuer Fuer Tuer Hoehe Aenderung Uebergabe koennen muessen spaeter zurueck Rueckblick gedrueckt auswaehlen Gebaeude Geraet Moebel Naehe Bruecke Wuensche pruefen'.split(' '))assert.ok(asciiUmlaut(word),word)
  for(const word of 'Strasse Grosse grosser heisst weiss schliessen Fuss draussen ausser Gruss Spass gleichmässig'.split(' '))assert.ok(asciiSharpS.test(word),word)
  for(const word of 'aktuell Aktuelles neue Neuer neuesten Feuer Anfeuerungen Israel Poesie Duett Quelle Browserquelle Steuerung steuert Zuschauer Abstimmungsdauer gedauert bauen Auftauen genaue schaue zuerst Sequenz Treue teuer Abenteuer Mauer sauer Frauen manuell virtuell'.split(' '))assert.ok(!asciiUmlaut(word),word)
  for(const word of 'Wasser Passwort lassen dass Schloss Abschluss Grundriss Adresse messen Essen Nass Körpermasse'.split(' '))assert.ok(!asciiSharpS.test(word),word)
})
