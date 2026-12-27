const languages=[
  ['sq','Albanian','Dritarja është hapur.'],
  ['ar','Arabic','النافذة مفتوحة.'],
  ['bn','Bengali','জানালাটি খোলা আছে।'],
  ['bg','Bulgarian','Прозорецът е отворен.'],
  ['zh','Chinese','窗户开着。'],
  ['cs','Czech','Okno je otevřené.'],
  ['da','Danish','Vinduet er åbent.'],
  ['nl','Dutch','Het raam staat open.'],
  ['en','English','The window is open.'],
  ['fi','Finnish','Ikkuna on auki.'],
  ['fr','French','La fenêtre est ouverte.'],
  ['ka','Georgian','ფანჯარა ღიაა.'],
  ['de','German','Das Fenster ist offen.'],
  ['el','Greek','Το παράθυρο είναι ανοιχτό.'],
  ['gu','Gujarati','બારી ખુલ્લી છે.'],
  ['he','Hebrew','החלון פתוח.'],
  ['hi','Hindi','खिड़की खुली है।'],
  ['hu','Hungarian','Az ablak nyitva van.'],
  ['id','Indonesian','Jendelanya terbuka.'],
  ['it','Italian','La finestra è aperta.'],
  ['ja','Japanese','窓が開いています。'],
  ['kn','Kannada','ಕಿಟಕಿ ತೆರೆದಿದೆ.'],
  ['ko','Korean','창문이 열려 있어요.'],
  ['ms','Malay','Tingkap itu terbuka.'],
  ['ml','Malayalam','ജനൽ തുറന്നിരിക്കുന്നു.'],
  ['mr','Marathi','खिडकी उघडी आहे.'],
  ['no','Norwegian','Vinduet er åpent.'],
  ['or','Odia','ଝରକା ଖୋଲା ଅଛି।'],
  ['pl','Polish','Okno jest otwarte.'],
  ['pt','Portuguese','A janela está aberta.'],
  ['pa','Punjabi','ਖਿੜਕੀ ਖੁੱਲ੍ਹੀ ਹੈ।'],
  ['ro','Romanian','Fereastra este deschisă.'],
  ['ru','Russian','Окно открыто.'],
  ['sk','Slovak','Okno je otvorené.'],
  ['es','Spanish','La ventana está abierta.'],
  ['sv','Swedish','Fönstret är öppet.'],
  ['tl','Tagalog','Bukas ang bintana.'],
  ['ta','Tamil','சாளரம் திறந்திருக்கிறது.'],
  ['te','Telugu','కిటికీ తెరిచి ఉంది.'],
  ['th','Thai','หน้าต่างเปิดอยู่'],
  ['tr','Turkish','Pencere açık.'],
  ['uk','Ukrainian','Вікно відчинене.'],
  ['ur','Urdu','کھڑکی کھلی ہے۔'],
  ['vi','Vietnamese','Cửa sổ đang mở.']
]
const samples=new Map(languages.map(([code,,sample])=>[code,sample]))
export const voiceLanguages=[['','Their own choice'],...languages.map(([code,label])=>[code,label])]
// Languages where a speech recogniser made at least as many mistakes as the new voice's test sentences have words.
export const roughLanguages=new Set('ar bn bg zh da ka gu hi hu kn ko ml mr or pa ro ru ta te ur'.split(' '))
export const voiceEngines=[['auto','The clearest for each language'],['new','New voices'],['old','Old voices']]
export const voiceSample=language=>samples.get(language)||samples.get('en')

// The plain Windows voices were the only ones in early saves. Their speed and pitch were tuned for them alone.
const plainWindows=v=>/^Microsoft /.test(v?.name||'')
export function voiceSelection(v){
  return {
    engine:['auto','new','old'].includes(v?.engine)?v.engine:(typeof v?.name==='string'&&v.name.trim()&&!plainWindows(v)?'old':'auto'),
    language:samples.has(v?.language)?v.language:''
  }
}

export function upgradeVoices(cast){
  for(const c of Object.values(cast||{})){
    const neutral=!c.voice?.engine&&plainWindows(c.voice)?{rate:0,pitch:0}:{}
    c.voice={...c.voice,...neutral,...voiceSelection(c.voice)}
  }
}

export function voiceRequest(member,params){
  const v=member?.voice
  return {...params,...voiceSelection(v),name:v?.name,rate:v?.rate,pitch:v?.pitch,age:member?.age,size:member?.look?.size}
}
