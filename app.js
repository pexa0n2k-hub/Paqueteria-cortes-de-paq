(() => {
"use strict";

const $ = id => document.getElementById(id);
const DB_KEY = "corte_paquetes_data";
const SERVICES_KEY = "corte_paquetes_services_v1";
const PAYMENTS_KEY = "corte_paquetes_payments_v1";
function readPayments(){
  try{const v=JSON.parse(localStorage.getItem(PAYMENTS_KEY)||"[]");return Array.isArray(v)?v:[];}catch(e){return [];}
}
function writePayments(list){
  try{localStorage.setItem(PAYMENTS_KEY,JSON.stringify(list));return true;}
  catch(e){alert("No se pudo guardar el pago. El almacenamiento está lleno.");return false;}
}
let services = readServices();
function readServices(){ try{ const v=JSON.parse(localStorage.getItem(SERVICES_KEY)||"[]"); return Array.isArray(v)?v:[]; }catch(e){ return []; } }
function saveServices(){ try{localStorage.setItem(SERVICES_KEY,JSON.stringify(services));return true;}catch(e){alert("No se pudo guardar el servicio. El almacenamiento está lleno.");return false;} }
const AUTO_DATE_KEY = "corte_paquetes_auto_date_v1";
let dateInitialized = false;
const OLD_KEYS = ["corte_paquetes_v1_12","corte_paquetes_v1_11","corte_paquetes_v1_10","corte_paquetes_v1_9","corte_paquetes_v1_8"];
const DEFAULTS = {
  records: {},                 // { "YYYY-MM-DD": number }
  rate: 0,                     // current default rate
  rateHistory: [],             // [{date, rate}]
  advances: {},                // { "YYYY-MM-DD": [{amount, concept}] }
  settings: {shade:62, blur:7, transparency:78, bg:null, accentMode:"auto", accent:"#72F4FF", theme:"glass"}
};

function cloneDefaults(){ return JSON.parse(JSON.stringify(DEFAULTS)); }
function safeRead(key){
  try { const raw=localStorage.getItem(key); return raw ? JSON.parse(raw) : null; }
  catch(e){ console.warn("No se pudo leer almacenamiento",e); return null; }
}
function safeWrite(){
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(state));
    return true;
  } catch(e){
    alert("No se pudo guardar. El almacenamiento del navegador está lleno. Si tienes un fondo muy pesado, quítalo desde Ajustes e inténtalo de nuevo.");
    console.error(e);
    return false;
  }
}
function dateKey(d){
  const x = d instanceof Date ? new Date(d) : new Date(d);
  if(Number.isNaN(x.getTime())) return "";
  return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}-${String(x.getDate()).padStart(2,"0")}`;
}
function parseDate(s){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(s||""))) return new Date(NaN);
  const [y,m,d]=s.split("-").map(Number);
  return new Date(y,m-1,d);
}
function monday(d){
  const x=new Date(d); x.setHours(0,0,0,0);
  x.setDate(x.getDate()-((x.getDay()+6)%7));
  return x;
}
function sunday(d){
  const x=monday(d); x.setDate(x.getDate()+6); x.setHours(23,59,59,999); return x;
}
function inCurrentWeek(s){
  const d=parseDate(s); if(Number.isNaN(d.getTime())) return false;
  const a=monday(new Date()), b=sunday(new Date());
  return d>=a && d<=b;
}
function weekKey(s){ return dateKey(monday(parseDate(s))); }
function money(n){return new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN"}).format(Number(n)||0);}
function esc(s){return String(s).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));}

function migrateOne(db,x){
  if(!x || typeof x!=="object") return;
  if(x.settings) db.settings={...db.settings,...x.settings};

  // Old rate formats
  if(typeof x.rate==="number" && !db.rate) db.rate=x.rate;
  if(x.rates && typeof x.rates==="object"){
    for(const [d,v] of Object.entries(x.rates)){
      if(/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Number(v))){
        db.rateHistory.push({date:d,rate:Number(v)});
      }
    }
  }

  // Old records can be keyed by a date or by week_date.
  if(x.data && typeof x.data==="object"){
    for(const [k,v] of Object.entries(x.data)){
      let d=null;
      const m=String(k).match(/(20\d{2}-\d{2}-\d{2})$/);
      if(m) d=m[1];
      else if(/^\d{4}-\d{2}-\d{2}$/.test(k)) d=k;
      if(d && Number.isFinite(Number(v))) db.records[d]=Math.max(0,Math.floor(Number(v)));
    }
  }
  if(x.advances && typeof x.advances==="object"){
    for(const [wk,list] of Object.entries(x.advances)){
      if(!Array.isArray(list)) continue;
      for(const item of list){
        const d=item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : null;
        if(!d) continue;
        db.advances[d] ??= [];
        db.advances[d].push({amount:Number(item.amount)||0,concept:String(item.concept||"Préstamo")});
      }
    }
  }
}

function makeState(){
  const base=cloneDefaults();
  const current=safeRead(DB_KEY);
  if(current && typeof current==="object"){
    if(current.records) base.records=current.records;
    if(typeof current.rate==="number") base.rate=current.rate;
    if(Array.isArray(current.rateHistory)) base.rateHistory=current.rateHistory;
    if(current.advances) base.advances=current.advances;
    if(current.settings) base.settings={...base.settings,...current.settings};
  } else {
    // One-time recovery from previous project versions.
    for(const k of OLD_KEYS) migrateOne(base,safeRead(k));
    if(base.rateHistory.length){
      base.rateHistory.sort((a,b)=>a.date.localeCompare(b.date));
      base.rate=Number(base.rateHistory.at(-1).rate)||base.rate;
    }
    try{localStorage.setItem(DB_KEY,JSON.stringify(base));}catch(e){}
  }
  // Normalize settings.
  base.settings={...cloneDefaults().settings,...(base.settings||{})};
  return base;
}

let state=makeState();

/* ===== v1.33 MultiTheme — robust runtime theme engine ===== */
const THEME_KEY="corte_paquetes_theme";
const THEMES={
  glass:{label:"Glass iOS Premium"},
  cyberpunk:{label:"Cyberpunk Pro"},
  luxury:{label:"Dark Luxury"},
  crystal:{label:"Cristal Fluido"}, angular:{label:"Cyberpunk Angular"}, matte:{label:"Minimalista Mate"},
  map:{label:"Mapa Protagonista"}, carousel:{label:"Tarjetas Deslizables"}, sidebar:{label:"Panel Lateral"},
  central:{label:"Tarjeta Grande Central"}, timeline:{label:"Timeline Vertical"}, hex:{label:"Hexagonal Modular"}, game:{label:"Tarjeta de Juego"},
  sidebarCrystal:{label:"11 · Menú Lateral Cristal"}, oval:{label:"12 · Tarjetas Ovaladas"},
  hexPro:{label:"13 · Hexagonal Pro"}, layered:{label:"14 · Cristal en Capas"},
  mapPro:{label:"15 · Mapa Protagonista X"}, carouselPro:{label:"16 · Carrusel Expandible"},
  timelinePro:{label:"17 · Timeline Operativo"}, organic:{label:"18 · Orgánico Líquido"},
  editorial:{label:"19 · Editorial"}, industrial:{label:"20 · Industrial"},
  overlayRose:{label:"21 · Overlay Neon Rose"}, overlayViolet:{label:"22 · Overlay Violet Cyan"},
  overlayMagenta:{label:"23 · Overlay Magenta"}, overlayMinimal:{label:"24 · Overlay Minimal Pink"},
  overlayRed:{label:"25 · Overlay Tactical Red"}, overlaySilver:{label:"26 · Overlay Silver"},
  overlayPurpleWhite:{label:"27 · Overlay Purple White"}, overlayCyberWave:{label:"28 · Overlay Cyber Wave"},
  overlayInferno:{label:"29 · Overlay Inferno"}, overlayFrame:{label:"30 · Overlay Frame Pro"},
  cyberHud:{label:"31 · Cyber HUD Neon"}, mechaRed:{label:"32 · Mecha Red Armor"}, neonStream:{label:"33 · Neon Stream"}, crystalTech:{label:"34 · Crystal Tech"}
};

/* ===== 200 additional full-app themes: 20 visual skins x 10 palettes ===== */
const EXTRA_THEMES={
  theme200_001:{label:"001 · Glass Aurora Arctic Cyan"},
  theme200_002:{label:"002 · Glass Aurora Royal Violet"},
  theme200_003:{label:"003 · Glass Aurora Ruby Red"},
  theme200_004:{label:"004 · Glass Aurora Emerald"},
  theme200_005:{label:"005 · Glass Aurora Golden Hour"},
  theme200_006:{label:"006 · Glass Aurora Electric Blue"},
  theme200_007:{label:"007 · Glass Aurora Rose Quartz"},
  theme200_008:{label:"008 · Glass Aurora Toxic Lime"},
  theme200_009:{label:"009 · Glass Aurora Solar Orange"},
  theme200_010:{label:"010 · Glass Aurora Pure Silver"},
  theme200_011:{label:"011 · Neon Grid Arctic Cyan"},
  theme200_012:{label:"012 · Neon Grid Royal Violet"},
  theme200_013:{label:"013 · Neon Grid Ruby Red"},
  theme200_014:{label:"014 · Neon Grid Emerald"},
  theme200_015:{label:"015 · Neon Grid Golden Hour"},
  theme200_016:{label:"016 · Neon Grid Electric Blue"},
  theme200_017:{label:"017 · Neon Grid Rose Quartz"},
  theme200_018:{label:"018 · Neon Grid Toxic Lime"},
  theme200_019:{label:"019 · Neon Grid Solar Orange"},
  theme200_020:{label:"020 · Neon Grid Pure Silver"},
  theme200_021:{label:"021 · Soft Bubble Arctic Cyan"},
  theme200_022:{label:"022 · Soft Bubble Royal Violet"},
  theme200_023:{label:"023 · Soft Bubble Ruby Red"},
  theme200_024:{label:"024 · Soft Bubble Emerald"},
  theme200_025:{label:"025 · Soft Bubble Golden Hour"},
  theme200_026:{label:"026 · Soft Bubble Electric Blue"},
  theme200_027:{label:"027 · Soft Bubble Rose Quartz"},
  theme200_028:{label:"028 · Soft Bubble Toxic Lime"},
  theme200_029:{label:"029 · Soft Bubble Solar Orange"},
  theme200_030:{label:"030 · Soft Bubble Pure Silver"},
  theme200_031:{label:"031 · Obsidian Edge Arctic Cyan"},
  theme200_032:{label:"032 · Obsidian Edge Royal Violet"},
  theme200_033:{label:"033 · Obsidian Edge Ruby Red"},
  theme200_034:{label:"034 · Obsidian Edge Emerald"},
  theme200_035:{label:"035 · Obsidian Edge Golden Hour"},
  theme200_036:{label:"036 · Obsidian Edge Electric Blue"},
  theme200_037:{label:"037 · Obsidian Edge Rose Quartz"},
  theme200_038:{label:"038 · Obsidian Edge Toxic Lime"},
  theme200_039:{label:"039 · Obsidian Edge Solar Orange"},
  theme200_040:{label:"040 · Obsidian Edge Pure Silver"},
  theme200_041:{label:"041 · Crystal Facets Arctic Cyan"},
  theme200_042:{label:"042 · Crystal Facets Royal Violet"},
  theme200_043:{label:"043 · Crystal Facets Ruby Red"},
  theme200_044:{label:"044 · Crystal Facets Emerald"},
  theme200_045:{label:"045 · Crystal Facets Golden Hour"},
  theme200_046:{label:"046 · Crystal Facets Electric Blue"},
  theme200_047:{label:"047 · Crystal Facets Rose Quartz"},
  theme200_048:{label:"048 · Crystal Facets Toxic Lime"},
  theme200_049:{label:"049 · Crystal Facets Solar Orange"},
  theme200_050:{label:"050 · Crystal Facets Pure Silver"},
  theme200_051:{label:"051 · Cyber HUD Arctic Cyan"},
  theme200_052:{label:"052 · Cyber HUD Royal Violet"},
  theme200_053:{label:"053 · Cyber HUD Ruby Red"},
  theme200_054:{label:"054 · Cyber HUD Emerald"},
  theme200_055:{label:"055 · Cyber HUD Golden Hour"},
  theme200_056:{label:"056 · Cyber HUD Electric Blue"},
  theme200_057:{label:"057 · Cyber HUD Rose Quartz"},
  theme200_058:{label:"058 · Cyber HUD Toxic Lime"},
  theme200_059:{label:"059 · Cyber HUD Solar Orange"},
  theme200_060:{label:"060 · Cyber HUD Pure Silver"},
  theme200_061:{label:"061 · Luxury Frame Arctic Cyan"},
  theme200_062:{label:"062 · Luxury Frame Royal Violet"},
  theme200_063:{label:"063 · Luxury Frame Ruby Red"},
  theme200_064:{label:"064 · Luxury Frame Emerald"},
  theme200_065:{label:"065 · Luxury Frame Golden Hour"},
  theme200_066:{label:"066 · Luxury Frame Electric Blue"},
  theme200_067:{label:"067 · Luxury Frame Rose Quartz"},
  theme200_068:{label:"068 · Luxury Frame Toxic Lime"},
  theme200_069:{label:"069 · Luxury Frame Solar Orange"},
  theme200_070:{label:"070 · Luxury Frame Pure Silver"},
  theme200_071:{label:"071 · Round Minimal Arctic Cyan"},
  theme200_072:{label:"072 · Round Minimal Royal Violet"},
  theme200_073:{label:"073 · Round Minimal Ruby Red"},
  theme200_074:{label:"074 · Round Minimal Emerald"},
  theme200_075:{label:"075 · Round Minimal Golden Hour"},
  theme200_076:{label:"076 · Round Minimal Electric Blue"},
  theme200_077:{label:"077 · Round Minimal Rose Quartz"},
  theme200_078:{label:"078 · Round Minimal Toxic Lime"},
  theme200_079:{label:"079 · Round Minimal Solar Orange"},
  theme200_080:{label:"080 · Round Minimal Pure Silver"},
  theme200_081:{label:"081 · Hex Matrix Arctic Cyan"},
  theme200_082:{label:"082 · Hex Matrix Royal Violet"},
  theme200_083:{label:"083 · Hex Matrix Ruby Red"},
  theme200_084:{label:"084 · Hex Matrix Emerald"},
  theme200_085:{label:"085 · Hex Matrix Golden Hour"},
  theme200_086:{label:"086 · Hex Matrix Electric Blue"},
  theme200_087:{label:"087 · Hex Matrix Rose Quartz"},
  theme200_088:{label:"088 · Hex Matrix Toxic Lime"},
  theme200_089:{label:"089 · Hex Matrix Solar Orange"},
  theme200_090:{label:"090 · Hex Matrix Pure Silver"},
  theme200_091:{label:"091 · Wave Fluid Arctic Cyan"},
  theme200_092:{label:"092 · Wave Fluid Royal Violet"},
  theme200_093:{label:"093 · Wave Fluid Ruby Red"},
  theme200_094:{label:"094 · Wave Fluid Emerald"},
  theme200_095:{label:"095 · Wave Fluid Golden Hour"},
  theme200_096:{label:"096 · Wave Fluid Electric Blue"},
  theme200_097:{label:"097 · Wave Fluid Rose Quartz"},
  theme200_098:{label:"098 · Wave Fluid Toxic Lime"},
  theme200_099:{label:"099 · Wave Fluid Solar Orange"},
  theme200_100:{label:"100 · Wave Fluid Pure Silver"},
  theme200_101:{label:"101 · Tech Blueprint Arctic Cyan"},
  theme200_102:{label:"102 · Tech Blueprint Royal Violet"},
  theme200_103:{label:"103 · Tech Blueprint Ruby Red"},
  theme200_104:{label:"104 · Tech Blueprint Emerald"},
  theme200_105:{label:"105 · Tech Blueprint Golden Hour"},
  theme200_106:{label:"106 · Tech Blueprint Electric Blue"},
  theme200_107:{label:"107 · Tech Blueprint Rose Quartz"},
  theme200_108:{label:"108 · Tech Blueprint Toxic Lime"},
  theme200_109:{label:"109 · Tech Blueprint Solar Orange"},
  theme200_110:{label:"110 · Tech Blueprint Pure Silver"},
  theme200_111:{label:"111 · Retro Pixel Arctic Cyan"},
  theme200_112:{label:"112 · Retro Pixel Royal Violet"},
  theme200_113:{label:"113 · Retro Pixel Ruby Red"},
  theme200_114:{label:"114 · Retro Pixel Emerald"},
  theme200_115:{label:"115 · Retro Pixel Golden Hour"},
  theme200_116:{label:"116 · Retro Pixel Electric Blue"},
  theme200_117:{label:"117 · Retro Pixel Rose Quartz"},
  theme200_118:{label:"118 · Retro Pixel Toxic Lime"},
  theme200_119:{label:"119 · Retro Pixel Solar Orange"},
  theme200_120:{label:"120 · Retro Pixel Pure Silver"},
  theme200_121:{label:"121 · Satin Matte Arctic Cyan"},
  theme200_122:{label:"122 · Satin Matte Royal Violet"},
  theme200_123:{label:"123 · Satin Matte Ruby Red"},
  theme200_124:{label:"124 · Satin Matte Emerald"},
  theme200_125:{label:"125 · Satin Matte Golden Hour"},
  theme200_126:{label:"126 · Satin Matte Electric Blue"},
  theme200_127:{label:"127 · Satin Matte Rose Quartz"},
  theme200_128:{label:"128 · Satin Matte Toxic Lime"},
  theme200_129:{label:"129 · Satin Matte Solar Orange"},
  theme200_130:{label:"130 · Satin Matte Pure Silver"},
  theme200_131:{label:"131 · Cosmic Glow Arctic Cyan"},
  theme200_132:{label:"132 · Cosmic Glow Royal Violet"},
  theme200_133:{label:"133 · Cosmic Glow Ruby Red"},
  theme200_134:{label:"134 · Cosmic Glow Emerald"},
  theme200_135:{label:"135 · Cosmic Glow Golden Hour"},
  theme200_136:{label:"136 · Cosmic Glow Electric Blue"},
  theme200_137:{label:"137 · Cosmic Glow Rose Quartz"},
  theme200_138:{label:"138 · Cosmic Glow Toxic Lime"},
  theme200_139:{label:"139 · Cosmic Glow Solar Orange"},
  theme200_140:{label:"140 · Cosmic Glow Pure Silver"},
  theme200_141:{label:"141 · Metallic Armor Arctic Cyan"},
  theme200_142:{label:"142 · Metallic Armor Royal Violet"},
  theme200_143:{label:"143 · Metallic Armor Ruby Red"},
  theme200_144:{label:"144 · Metallic Armor Emerald"},
  theme200_145:{label:"145 · Metallic Armor Golden Hour"},
  theme200_146:{label:"146 · Metallic Armor Electric Blue"},
  theme200_147:{label:"147 · Metallic Armor Rose Quartz"},
  theme200_148:{label:"148 · Metallic Armor Toxic Lime"},
  theme200_149:{label:"149 · Metallic Armor Solar Orange"},
  theme200_150:{label:"150 · Metallic Armor Pure Silver"},
  theme200_151:{label:"151 · Tokyo Pulse Arctic Cyan"},
  theme200_152:{label:"152 · Tokyo Pulse Royal Violet"},
  theme200_153:{label:"153 · Tokyo Pulse Ruby Red"},
  theme200_154:{label:"154 · Tokyo Pulse Emerald"},
  theme200_155:{label:"155 · Tokyo Pulse Golden Hour"},
  theme200_156:{label:"156 · Tokyo Pulse Electric Blue"},
  theme200_157:{label:"157 · Tokyo Pulse Rose Quartz"},
  theme200_158:{label:"158 · Tokyo Pulse Toxic Lime"},
  theme200_159:{label:"159 · Tokyo Pulse Solar Orange"},
  theme200_160:{label:"160 · Tokyo Pulse Pure Silver"},
  theme200_161:{label:"161 · Deep Ocean Arctic Cyan"},
  theme200_162:{label:"162 · Deep Ocean Royal Violet"},
  theme200_163:{label:"163 · Deep Ocean Ruby Red"},
  theme200_164:{label:"164 · Deep Ocean Emerald"},
  theme200_165:{label:"165 · Deep Ocean Golden Hour"},
  theme200_166:{label:"166 · Deep Ocean Electric Blue"},
  theme200_167:{label:"167 · Deep Ocean Rose Quartz"},
  theme200_168:{label:"168 · Deep Ocean Toxic Lime"},
  theme200_169:{label:"169 · Deep Ocean Solar Orange"},
  theme200_170:{label:"170 · Deep Ocean Pure Silver"},
  theme200_171:{label:"171 · Prism Glass Arctic Cyan"},
  theme200_172:{label:"172 · Prism Glass Royal Violet"},
  theme200_173:{label:"173 · Prism Glass Ruby Red"},
  theme200_174:{label:"174 · Prism Glass Emerald"},
  theme200_175:{label:"175 · Prism Glass Golden Hour"},
  theme200_176:{label:"176 · Prism Glass Electric Blue"},
  theme200_177:{label:"177 · Prism Glass Rose Quartz"},
  theme200_178:{label:"178 · Prism Glass Toxic Lime"},
  theme200_179:{label:"179 · Prism Glass Solar Orange"},
  theme200_180:{label:"180 · Prism Glass Pure Silver"},
  theme200_181:{label:"181 · Editorial Card Arctic Cyan"},
  theme200_182:{label:"182 · Editorial Card Royal Violet"},
  theme200_183:{label:"183 · Editorial Card Ruby Red"},
  theme200_184:{label:"184 · Editorial Card Emerald"},
  theme200_185:{label:"185 · Editorial Card Golden Hour"},
  theme200_186:{label:"186 · Editorial Card Electric Blue"},
  theme200_187:{label:"187 · Editorial Card Rose Quartz"},
  theme200_188:{label:"188 · Editorial Card Toxic Lime"},
  theme200_189:{label:"189 · Editorial Card Solar Orange"},
  theme200_190:{label:"190 · Editorial Card Pure Silver"},
  theme200_191:{label:"191 · Circuit Pro Arctic Cyan"},
  theme200_192:{label:"192 · Circuit Pro Royal Violet"},
  theme200_193:{label:"193 · Circuit Pro Ruby Red"},
  theme200_194:{label:"194 · Circuit Pro Emerald"},
  theme200_195:{label:"195 · Circuit Pro Golden Hour"},
  theme200_196:{label:"196 · Circuit Pro Electric Blue"},
  theme200_197:{label:"197 · Circuit Pro Rose Quartz"},
  theme200_198:{label:"198 · Circuit Pro Toxic Lime"},
  theme200_199:{label:"199 · Circuit Pro Solar Orange"},
  theme200_200:{label:"200 · Circuit Pro Pure Silver"},
};
Object.assign(THEMES,EXTRA_THEMES);
const EXTRA_THEME_META={"theme200_001": {"color": "#72F4FF", "radius": 28, "kind": "glass"}, "theme200_002": {"color": "#A78BFA", "radius": 28, "kind": "glass"}, "theme200_003": {"color": "#FF4567", "radius": 28, "kind": "glass"}, "theme200_004": {"color": "#35E6A5", "radius": 28, "kind": "glass"}, "theme200_005": {"color": "#F6C453", "radius": 28, "kind": "glass"}, "theme200_006": {"color": "#4285FF", "radius": 28, "kind": "glass"}, "theme200_007": {"color": "#FF80AB", "radius": 28, "kind": "glass"}, "theme200_008": {"color": "#C5F542", "radius": 28, "kind": "glass"}, "theme200_009": {"color": "#FF8A3D", "radius": 28, "kind": "glass"}, "theme200_010": {"color": "#D6E2F0", "radius": 28, "kind": "glass"}, "theme200_011": {"color": "#72F4FF", "radius": 8, "kind": "grid"}, "theme200_012": {"color": "#A78BFA", "radius": 8, "kind": "grid"}, "theme200_013": {"color": "#FF4567", "radius": 8, "kind": "grid"}, "theme200_014": {"color": "#35E6A5", "radius": 8, "kind": "grid"}, "theme200_015": {"color": "#F6C453", "radius": 8, "kind": "grid"}, "theme200_016": {"color": "#4285FF", "radius": 8, "kind": "grid"}, "theme200_017": {"color": "#FF80AB", "radius": 8, "kind": "grid"}, "theme200_018": {"color": "#C5F542", "radius": 8, "kind": "grid"}, "theme200_019": {"color": "#FF8A3D", "radius": 8, "kind": "grid"}, "theme200_020": {"color": "#D6E2F0", "radius": 8, "kind": "grid"}, "theme200_021": {"color": "#72F4FF", "radius": 34, "kind": "bubble"}, "theme200_022": {"color": "#A78BFA", "radius": 34, "kind": "bubble"}, "theme200_023": {"color": "#FF4567", "radius": 34, "kind": "bubble"}, "theme200_024": {"color": "#35E6A5", "radius": 34, "kind": "bubble"}, "theme200_025": {"color": "#F6C453", "radius": 34, "kind": "bubble"}, "theme200_026": {"color": "#4285FF", "radius": 34, "kind": "bubble"}, "theme200_027": {"color": "#FF80AB", "radius": 34, "kind": "bubble"}, "theme200_028": {"color": "#C5F542", "radius": 34, "kind": "bubble"}, "theme200_029": {"color": "#FF8A3D", "radius": 34, "kind": "bubble"}, "theme200_030": {"color": "#D6E2F0", "radius": 34, "kind": "bubble"}, "theme200_031": {"color": "#72F4FF", "radius": 14, "kind": "edge"}, "theme200_032": {"color": "#A78BFA", "radius": 14, "kind": "edge"}, "theme200_033": {"color": "#FF4567", "radius": 14, "kind": "edge"}, "theme200_034": {"color": "#35E6A5", "radius": 14, "kind": "edge"}, "theme200_035": {"color": "#F6C453", "radius": 14, "kind": "edge"}, "theme200_036": {"color": "#4285FF", "radius": 14, "kind": "edge"}, "theme200_037": {"color": "#FF80AB", "radius": 14, "kind": "edge"}, "theme200_038": {"color": "#C5F542", "radius": 14, "kind": "edge"}, "theme200_039": {"color": "#FF8A3D", "radius": 14, "kind": "edge"}, "theme200_040": {"color": "#D6E2F0", "radius": 14, "kind": "edge"}, "theme200_041": {"color": "#72F4FF", "radius": 22, "kind": "crystal"}, "theme200_042": {"color": "#A78BFA", "radius": 22, "kind": "crystal"}, "theme200_043": {"color": "#FF4567", "radius": 22, "kind": "crystal"}, "theme200_044": {"color": "#35E6A5", "radius": 22, "kind": "crystal"}, "theme200_045": {"color": "#F6C453", "radius": 22, "kind": "crystal"}, "theme200_046": {"color": "#4285FF", "radius": 22, "kind": "crystal"}, "theme200_047": {"color": "#FF80AB", "radius": 22, "kind": "crystal"}, "theme200_048": {"color": "#C5F542", "radius": 22, "kind": "crystal"}, "theme200_049": {"color": "#FF8A3D", "radius": 22, "kind": "crystal"}, "theme200_050": {"color": "#D6E2F0", "radius": 22, "kind": "crystal"}, "theme200_051": {"color": "#72F4FF", "radius": 4, "kind": "hud"}, "theme200_052": {"color": "#A78BFA", "radius": 4, "kind": "hud"}, "theme200_053": {"color": "#FF4567", "radius": 4, "kind": "hud"}, "theme200_054": {"color": "#35E6A5", "radius": 4, "kind": "hud"}, "theme200_055": {"color": "#F6C453", "radius": 4, "kind": "hud"}, "theme200_056": {"color": "#4285FF", "radius": 4, "kind": "hud"}, "theme200_057": {"color": "#FF80AB", "radius": 4, "kind": "hud"}, "theme200_058": {"color": "#C5F542", "radius": 4, "kind": "hud"}, "theme200_059": {"color": "#FF8A3D", "radius": 4, "kind": "hud"}, "theme200_060": {"color": "#D6E2F0", "radius": 4, "kind": "hud"}, "theme200_061": {"color": "#72F4FF", "radius": 18, "kind": "luxury"}, "theme200_062": {"color": "#A78BFA", "radius": 18, "kind": "luxury"}, "theme200_063": {"color": "#FF4567", "radius": 18, "kind": "luxury"}, "theme200_064": {"color": "#35E6A5", "radius": 18, "kind": "luxury"}, "theme200_065": {"color": "#F6C453", "radius": 18, "kind": "luxury"}, "theme200_066": {"color": "#4285FF", "radius": 18, "kind": "luxury"}, "theme200_067": {"color": "#FF80AB", "radius": 18, "kind": "luxury"}, "theme200_068": {"color": "#C5F542", "radius": 18, "kind": "luxury"}, "theme200_069": {"color": "#FF8A3D", "radius": 18, "kind": "luxury"}, "theme200_070": {"color": "#D6E2F0", "radius": 18, "kind": "luxury"}, "theme200_071": {"color": "#72F4FF", "radius": 30, "kind": "minimal"}, "theme200_072": {"color": "#A78BFA", "radius": 30, "kind": "minimal"}, "theme200_073": {"color": "#FF4567", "radius": 30, "kind": "minimal"}, "theme200_074": {"color": "#35E6A5", "radius": 30, "kind": "minimal"}, "theme200_075": {"color": "#F6C453", "radius": 30, "kind": "minimal"}, "theme200_076": {"color": "#4285FF", "radius": 30, "kind": "minimal"}, "theme200_077": {"color": "#FF80AB", "radius": 30, "kind": "minimal"}, "theme200_078": {"color": "#C5F542", "radius": 30, "kind": "minimal"}, "theme200_079": {"color": "#FF8A3D", "radius": 30, "kind": "minimal"}, "theme200_080": {"color": "#D6E2F0", "radius": 30, "kind": "minimal"}, "theme200_081": {"color": "#72F4FF", "radius": 8, "kind": "hex"}, "theme200_082": {"color": "#A78BFA", "radius": 8, "kind": "hex"}, "theme200_083": {"color": "#FF4567", "radius": 8, "kind": "hex"}, "theme200_084": {"color": "#35E6A5", "radius": 8, "kind": "hex"}, "theme200_085": {"color": "#F6C453", "radius": 8, "kind": "hex"}, "theme200_086": {"color": "#4285FF", "radius": 8, "kind": "hex"}, "theme200_087": {"color": "#FF80AB", "radius": 8, "kind": "hex"}, "theme200_088": {"color": "#C5F542", "radius": 8, "kind": "hex"}, "theme200_089": {"color": "#FF8A3D", "radius": 8, "kind": "hex"}, "theme200_090": {"color": "#D6E2F0", "radius": 8, "kind": "hex"}, "theme200_091": {"color": "#72F4FF", "radius": 26, "kind": "wave"}, "theme200_092": {"color": "#A78BFA", "radius": 26, "kind": "wave"}, "theme200_093": {"color": "#FF4567", "radius": 26, "kind": "wave"}, "theme200_094": {"color": "#35E6A5", "radius": 26, "kind": "wave"}, "theme200_095": {"color": "#F6C453", "radius": 26, "kind": "wave"}, "theme200_096": {"color": "#4285FF", "radius": 26, "kind": "wave"}, "theme200_097": {"color": "#FF80AB", "radius": 26, "kind": "wave"}, "theme200_098": {"color": "#C5F542", "radius": 26, "kind": "wave"}, "theme200_099": {"color": "#FF8A3D", "radius": 26, "kind": "wave"}, "theme200_100": {"color": "#D6E2F0", "radius": 26, "kind": "wave"}, "theme200_101": {"color": "#72F4FF", "radius": 12, "kind": "blueprint"}, "theme200_102": {"color": "#A78BFA", "radius": 12, "kind": "blueprint"}, "theme200_103": {"color": "#FF4567", "radius": 12, "kind": "blueprint"}, "theme200_104": {"color": "#35E6A5", "radius": 12, "kind": "blueprint"}, "theme200_105": {"color": "#F6C453", "radius": 12, "kind": "blueprint"}, "theme200_106": {"color": "#4285FF", "radius": 12, "kind": "blueprint"}, "theme200_107": {"color": "#FF80AB", "radius": 12, "kind": "blueprint"}, "theme200_108": {"color": "#C5F542", "radius": 12, "kind": "blueprint"}, "theme200_109": {"color": "#FF8A3D", "radius": 12, "kind": "blueprint"}, "theme200_110": {"color": "#D6E2F0", "radius": 12, "kind": "blueprint"}, "theme200_111": {"color": "#72F4FF", "radius": 4, "kind": "pixel"}, "theme200_112": {"color": "#A78BFA", "radius": 4, "kind": "pixel"}, "theme200_113": {"color": "#FF4567", "radius": 4, "kind": "pixel"}, "theme200_114": {"color": "#35E6A5", "radius": 4, "kind": "pixel"}, "theme200_115": {"color": "#F6C453", "radius": 4, "kind": "pixel"}, "theme200_116": {"color": "#4285FF", "radius": 4, "kind": "pixel"}, "theme200_117": {"color": "#FF80AB", "radius": 4, "kind": "pixel"}, "theme200_118": {"color": "#C5F542", "radius": 4, "kind": "pixel"}, "theme200_119": {"color": "#FF8A3D", "radius": 4, "kind": "pixel"}, "theme200_120": {"color": "#D6E2F0", "radius": 4, "kind": "pixel"}, "theme200_121": {"color": "#72F4FF", "radius": 16, "kind": "matte"}, "theme200_122": {"color": "#A78BFA", "radius": 16, "kind": "matte"}, "theme200_123": {"color": "#FF4567", "radius": 16, "kind": "matte"}, "theme200_124": {"color": "#35E6A5", "radius": 16, "kind": "matte"}, "theme200_125": {"color": "#F6C453", "radius": 16, "kind": "matte"}, "theme200_126": {"color": "#4285FF", "radius": 16, "kind": "matte"}, "theme200_127": {"color": "#FF80AB", "radius": 16, "kind": "matte"}, "theme200_128": {"color": "#C5F542", "radius": 16, "kind": "matte"}, "theme200_129": {"color": "#FF8A3D", "radius": 16, "kind": "matte"}, "theme200_130": {"color": "#D6E2F0", "radius": 16, "kind": "matte"}, "theme200_131": {"color": "#72F4FF", "radius": 32, "kind": "cosmic"}, "theme200_132": {"color": "#A78BFA", "radius": 32, "kind": "cosmic"}, "theme200_133": {"color": "#FF4567", "radius": 32, "kind": "cosmic"}, "theme200_134": {"color": "#35E6A5", "radius": 32, "kind": "cosmic"}, "theme200_135": {"color": "#F6C453", "radius": 32, "kind": "cosmic"}, "theme200_136": {"color": "#4285FF", "radius": 32, "kind": "cosmic"}, "theme200_137": {"color": "#FF80AB", "radius": 32, "kind": "cosmic"}, "theme200_138": {"color": "#C5F542", "radius": 32, "kind": "cosmic"}, "theme200_139": {"color": "#FF8A3D", "radius": 32, "kind": "cosmic"}, "theme200_140": {"color": "#D6E2F0", "radius": 32, "kind": "cosmic"}, "theme200_141": {"color": "#72F4FF", "radius": 10, "kind": "metal"}, "theme200_142": {"color": "#A78BFA", "radius": 10, "kind": "metal"}, "theme200_143": {"color": "#FF4567", "radius": 10, "kind": "metal"}, "theme200_144": {"color": "#35E6A5", "radius": 10, "kind": "metal"}, "theme200_145": {"color": "#F6C453", "radius": 10, "kind": "metal"}, "theme200_146": {"color": "#4285FF", "radius": 10, "kind": "metal"}, "theme200_147": {"color": "#FF80AB", "radius": 10, "kind": "metal"}, "theme200_148": {"color": "#C5F542", "radius": 10, "kind": "metal"}, "theme200_149": {"color": "#FF8A3D", "radius": 10, "kind": "metal"}, "theme200_150": {"color": "#D6E2F0", "radius": 10, "kind": "metal"}, "theme200_151": {"color": "#72F4FF", "radius": 20, "kind": "tokyo"}, "theme200_152": {"color": "#A78BFA", "radius": 20, "kind": "tokyo"}, "theme200_153": {"color": "#FF4567", "radius": 20, "kind": "tokyo"}, "theme200_154": {"color": "#35E6A5", "radius": 20, "kind": "tokyo"}, "theme200_155": {"color": "#F6C453", "radius": 20, "kind": "tokyo"}, "theme200_156": {"color": "#4285FF", "radius": 20, "kind": "tokyo"}, "theme200_157": {"color": "#FF80AB", "radius": 20, "kind": "tokyo"}, "theme200_158": {"color": "#C5F542", "radius": 20, "kind": "tokyo"}, "theme200_159": {"color": "#FF8A3D", "radius": 20, "kind": "tokyo"}, "theme200_160": {"color": "#D6E2F0", "radius": 20, "kind": "tokyo"}, "theme200_161": {"color": "#72F4FF", "radius": 24, "kind": "ocean"}, "theme200_162": {"color": "#A78BFA", "radius": 24, "kind": "ocean"}, "theme200_163": {"color": "#FF4567", "radius": 24, "kind": "ocean"}, "theme200_164": {"color": "#35E6A5", "radius": 24, "kind": "ocean"}, "theme200_165": {"color": "#F6C453", "radius": 24, "kind": "ocean"}, "theme200_166": {"color": "#4285FF", "radius": 24, "kind": "ocean"}, "theme200_167": {"color": "#FF80AB", "radius": 24, "kind": "ocean"}, "theme200_168": {"color": "#C5F542", "radius": 24, "kind": "ocean"}, "theme200_169": {"color": "#FF8A3D", "radius": 24, "kind": "ocean"}, "theme200_170": {"color": "#D6E2F0", "radius": 24, "kind": "ocean"}, "theme200_171": {"color": "#72F4FF", "radius": 28, "kind": "prism"}, "theme200_172": {"color": "#A78BFA", "radius": 28, "kind": "prism"}, "theme200_173": {"color": "#FF4567", "radius": 28, "kind": "prism"}, "theme200_174": {"color": "#35E6A5", "radius": 28, "kind": "prism"}, "theme200_175": {"color": "#F6C453", "radius": 28, "kind": "prism"}, "theme200_176": {"color": "#4285FF", "radius": 28, "kind": "prism"}, "theme200_177": {"color": "#FF80AB", "radius": 28, "kind": "prism"}, "theme200_178": {"color": "#C5F542", "radius": 28, "kind": "prism"}, "theme200_179": {"color": "#FF8A3D", "radius": 28, "kind": "prism"}, "theme200_180": {"color": "#D6E2F0", "radius": 28, "kind": "prism"}, "theme200_181": {"color": "#72F4FF", "radius": 6, "kind": "editorial"}, "theme200_182": {"color": "#A78BFA", "radius": 6, "kind": "editorial"}, "theme200_183": {"color": "#FF4567", "radius": 6, "kind": "editorial"}, "theme200_184": {"color": "#35E6A5", "radius": 6, "kind": "editorial"}, "theme200_185": {"color": "#F6C453", "radius": 6, "kind": "editorial"}, "theme200_186": {"color": "#4285FF", "radius": 6, "kind": "editorial"}, "theme200_187": {"color": "#FF80AB", "radius": 6, "kind": "editorial"}, "theme200_188": {"color": "#C5F542", "radius": 6, "kind": "editorial"}, "theme200_189": {"color": "#FF8A3D", "radius": 6, "kind": "editorial"}, "theme200_190": {"color": "#D6E2F0", "radius": 6, "kind": "editorial"}, "theme200_191": {"color": "#72F4FF", "radius": 12, "kind": "circuit"}, "theme200_192": {"color": "#A78BFA", "radius": 12, "kind": "circuit"}, "theme200_193": {"color": "#FF4567", "radius": 12, "kind": "circuit"}, "theme200_194": {"color": "#35E6A5", "radius": 12, "kind": "circuit"}, "theme200_195": {"color": "#F6C453", "radius": 12, "kind": "circuit"}, "theme200_196": {"color": "#4285FF", "radius": 12, "kind": "circuit"}, "theme200_197": {"color": "#FF80AB", "radius": 12, "kind": "circuit"}, "theme200_198": {"color": "#C5F542", "radius": 12, "kind": "circuit"}, "theme200_199": {"color": "#FF8A3D", "radius": 12, "kind": "circuit"}, "theme200_200": {"color": "#D6E2F0", "radius": 12, "kind": "circuit"}};
function buildExtendedThemes(){
  const picker=document.getElementById("themePicker");
  if(!picker || picker.dataset.extra200==="ready") return;
  const search=document.createElement("input");
  search.type="search";
  search.className="extraThemeSearch";
  search.placeholder="Buscar entre 200 temas…";
  search.setAttribute("aria-label","Buscar tema entre los 200 temas adicionales");
  search.autocomplete="off";
  search.style.cssText="width:100%;box-sizing:border-box;padding:12px 14px;margin:4px 0 10px;border-radius:16px;background:rgba(8,12,24,.92);color:inherit;border:1px solid rgba(255,255,255,.28);grid-column:1/-1;position:sticky;top:0;z-index:5;";

  const style=document.createElement("style");
  style.id="extra200ThemeStyles";
  style.textContent=Object.entries(EXTRA_THEME_META).map(([key,m])=>{
    const rgb=m.color.match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16)).join(",");
    let radius=m.radius+"px";
    let cardBg="linear-gradient(135deg,rgba(255,255,255,.16),rgba(255,255,255,.045))";
    let border="rgba("+rgb+",.42)";
    let shadow="0 16px 40px rgba(0,0,0,.32),0 0 22px rgba("+rgb+",.12)";
    if(m.kind==="matte"){cardBg="rgba(15,20,32,.94)";shadow="0 12px 30px rgba(0,0,0,.35)";}
    if(m.kind==="luxury"){cardBg="linear-gradient(145deg,rgba(20,20,25,.98),rgba(5,7,12,.94))";border="rgba("+rgb+",.65)";}
    if(m.kind==="crystal"||m.kind==="prism") cardBg="linear-gradient(135deg,rgba(255,255,255,.24),rgba("+rgb+",.08),rgba(255,255,255,.04))";
    if(m.kind==="pixel") radius="6px";
    if(m.kind==="hex") radius="12px";
    if(m.kind==="bubble") radius="36px";
    if(m.kind==="edge") radius="10px";
    if(m.kind==="hud") radius="4px";
    return `body[data-theme="${key}"]{--accent:${m.color};--accent-rgb:${rgb};--accent-glow:rgba(${rgb},.34);--accent-soft:rgba(${rgb},.14)}body[data-theme="${key}"] .glass,body[data-theme="${key}"] .card,body[data-theme="${key}"] .panel,body[data-theme="${key}"] .themeOption{border-color:${border}!important;border-radius:${radius}!important;box-shadow:${shadow};background-image:${cardBg}}body[data-theme="${key}"] .primary,body[data-theme="${key}"] .neonBtn,body[data-theme="${key}"] .tab.active{border-color:${m.color}!important;box-shadow:0 0 16px rgba(${rgb},.24)}`;
  }).join("\n");
  if(!document.getElementById("extra200ThemeStyles")) document.head.appendChild(style);

  // El buscador va al principio del selector, no después de los 34 temas originales.
  picker.prepend(search);
  const frag=document.createDocumentFragment();
  Object.entries(EXTRA_THEME_META).forEach(([key,m])=>{
    const data=THEMES[key];
    if(!data) return;
    const btn=document.createElement("button");
    btn.type="button";
    btn.className="themeOption extraThemeOption";
    btn.dataset.theme=key;
    btn.setAttribute("role","radio");
    btn.setAttribute("aria-checked","false");
    const preview=document.createElement("span");
    preview.className="themePreview";
    preview.style.cssText=`background:linear-gradient(135deg,${m.color},#090d1b);border-radius:${m.radius}px`;
    preview.innerHTML="<i></i><b></b><em></em>";
    const info=document.createElement("span");
    const title=document.createElement("strong");
    title.textContent=data.label;
    const desc=document.createElement("small");
    desc.textContent="Nuevo tema · App + compartir";
    info.append(title,desc);
    const check=document.createElement("span");
    check.className="themeCheck";
    check.textContent="✓";
    btn.append(preview,info,check);
    frag.appendChild(btn);
  });
  picker.appendChild(frag);
  const updateFilter=()=>{
    const q=search.value.trim().toLocaleLowerCase();
    picker.querySelectorAll(".extraThemeOption").forEach(btn=>{
      btn.hidden=!!q && !btn.textContent.toLocaleLowerCase().includes(q);
    });
  };
  search.addEventListener("input",updateFilter);
  picker.dataset.extra200="ready";
  picker.dataset.extra200Count=String(picker.querySelectorAll(".extraThemeOption").length);
}
function normalizeTheme(value){return THEMES[value]?value:"glass";}
function getTheme(){
  let theme=state?.settings?.theme||"glass";
  try{const saved=localStorage.getItem(THEME_KEY);if(saved)theme=saved;}catch(e){}
  return normalizeTheme(theme);
}
function applyTheme(theme=getTheme(),persist=true){
  theme=normalizeTheme(theme);
  if(state?.settings) state.settings.theme=theme;
  document.body.dataset.theme=theme;
  document.documentElement.dataset.theme=theme;
  document.body.classList.remove(...Object.keys(THEMES).map(t=>"theme-"+t));
  document.body.classList.add("theme-"+theme);
  if(persist){try{localStorage.setItem(THEME_KEY,theme)}catch(e){}}
  const label=$("themeCurrentLabel");
  if(label) label.textContent=THEMES[theme].label;
  document.querySelectorAll(".themeOption").forEach(btn=>{
    const active=btn.dataset.theme===theme;
    btn.classList.toggle("active",active);
    btn.setAttribute("aria-checked",active?"true":"false");
  });
  return theme;
}
function bindThemes(){
  try{buildExtendedThemes();}catch(themeCatalogError){console.error("No se pudo cargar el catálogo extendido de temas",themeCatalogError);}
  applyTheme(getTheme(),false);
  document.querySelectorAll(".themeOption").forEach(btn=>{
    btn.addEventListener("click",()=>{
      const theme=applyTheme(btn.dataset.theme,true);
      if(state?.settings){state.settings.theme=theme;safeWrite();}
      btn.blur();
    });
  });
}

function rateFor(date){
  let result=Number(state.rate)||0;
  for(const r of state.rateHistory){
    if(r.date<=date) result=Number(r.rate)||0;
  }
  return result;
}

/* ===== v1.29 Historial de Cortes Semanales ===== */
const WEEKLY_CUTS_KEY="corte_paquetes_weekly_cuts";
function readWeeklyCuts(){
  try{
    const raw=localStorage.getItem(WEEKLY_CUTS_KEY);
    const arr=raw?JSON.parse(raw):[];
    return Array.isArray(arr)?arr:[];
  }catch(e){return []}
}
function writeWeeklyCuts(arr){
  try{localStorage.setItem(WEEKLY_CUTS_KEY,JSON.stringify(arr));return true}
  catch(e){console.warn("No se pudo guardar historial de cortes",e);return false}
}
function cutDataForRange(start,end,forcedRate=null){
  const startDate=start instanceof Date?new Date(start):parseDate(start);
  const endDate=end instanceof Date?new Date(end):parseDate(end);
  startDate.setHours(0,0,0,0); endDate.setHours(23,59,59,999);
  const startKey=dateKey(startDate), endKey=dateKey(endDate);
  const entries=Object.entries(state.records)
    .filter(([d])=>d>=startKey&&d<=endKey)
    .sort((a,b)=>a[0].localeCompare(b[0]));
  const total=entries.reduce((sum,[,v])=>sum+Number(v||0),0);
  const rate=forcedRate===null?rateFor(dateKey(new Date())):Number(forcedRate)||0;
  const advances=[];
  for(const [d,list] of Object.entries(state.advances)){
    if(d>=startKey&&d<=endKey&&Array.isArray(list)){
      for(const x of list) advances.push({date:d,amount:Number(x.amount)||0,concept:String(x.concept||"Préstamo")});
    }
  }
  const adv=advances.reduce((sum,x)=>sum+Number(x.amount||0),0);
  const serviceEntries=services.filter(x=>x.date>=startKey&&x.date<=endKey).map(x=>({...x}));
  const serviceTotal=serviceEntries.reduce((sum,x)=>sum+(Number(x.amount)||0),0);
  const payments=readPayments().filter(x=>x.weekStart===startKey).map(x=>({...x}));
  const paid=payments.reduce((sum,x)=>sum+(Number(x.amount)||0),0);
  const balance=Math.max(0,total*rate+serviceTotal-adv-paid);
  const days=[];
  for(let i=0;i<7;i++){
    const dt=new Date(startDate);dt.setDate(startDate.getDate()+i);
    const key=dateKey(dt);
    days.push({date:key,value:Number(state.records[key]||0),has:Object.prototype.hasOwnProperty.call(state.records,key)});
  }
  return {
    start:startDate,end:endDate,startKey,endKey,total,rate,gross:total*rate,adv,serviceTotal,net:total*rate+serviceTotal-adv,
    entries,advances,serviceEntries,serviceTotal,payments,paid,balance,days,
    bg:state.settings.bg||null,shade:Number(state.settings.shade??62),
    accentMode:state.settings.accentMode||"auto",accent:state.settings.accent||"#72F4FF"
  };
}
function snapshotFromCut(cut){
  return {
    id:cut.startKey,
    weekStart:cut.startKey,
    weekEnd:cut.endKey,
    total:Number(cut.total)||0,
    rate:Number(cut.rate)||0,
    gross:Number(cut.gross)||0,
    adv:Number(cut.adv)||0,
    serviceTotal:Number(cut.serviceTotal)||0,
    services:(cut.serviceEntries||[]).map(x=>({...x})),
    payments:(cut.payments||[]).map(x=>({...x})),
    paid:Number(cut.paid)||0,balance:Number(cut.balance??((Number(cut.net)||0)-(Number(cut.paid)||0)))||0,
    net:Number(cut.net)||0,
    closed:!!cut.closed,closedAt:cut.closedAt||null,
    days:(cut.days||[]).map(x=>({date:x.date,value:Number(x.value)||0,has:!!x.has})),
    advances:(cut.advances||[]).map(x=>({date:x.date,amount:Number(x.amount)||0,concept:String(x.concept||"Préstamo")})),
    bg:cut.bg||null,shade:Number(cut.shade??62),
    accentMode:cut.accentMode||"auto",accent:cut.accent||"#72F4FF",
    savedAt:Date.now(),version:"1.42.9"
  };
}
function saveWeeklyCut(cut){
  const snap=snapshotFromCut(cut), all=readWeeklyCuts();
  const idx=all.findIndex(x=>x.weekStart===snap.weekStart);
  if(idx>=0) all[idx]={...all[idx],...snap}; else all.push(snap);
  all.sort((a,b)=>String(b.weekStart).localeCompare(String(a.weekStart)));
  writeWeeklyCuts(all);
  return snap;
}
function archiveCompletedWeeks(){
  const currentStart=dateKey(monday(new Date()));
  const keys=new Set([...Object.keys(state.records),...Object.keys(state.advances),...services.map(x=>x.date)]);
  const weeks=[...keys].filter(Boolean).map(weekKey).filter(w=>w&&w<currentStart);
  for(const w of new Set(weeks)){
    // A manually closed week is a frozen snapshot; auto-archive must not overwrite it.
    const existing=readWeeklyCuts().find(x=>x.weekStart===w);
    if(existing&&existing.closed)continue;
    const st=parseDate(w), en=new Date(st);en.setDate(st.getDate()+6);
    saveWeeklyCut(cutDataForRange(st,en,rateFor(dateKey(en))));
  }
}
function snapshotToCut(s){
  const st=parseDate(s.weekStart),en=parseDate(s.weekEnd);
  const entries=(s.days||[]).filter(x=>x.has||Number(x.value)>0).map(x=>[x.date,Number(x.value)||0]);
  return {start:st,end:en,startKey:s.weekStart,endKey:s.weekEnd,total:Number(s.total)||0,rate:Number(s.rate)||0,gross:Number(s.gross)||0,adv:Number(s.adv)||0,serviceTotal:Number(s.serviceTotal)||0,services:s.services||[],payments:s.payments||[],paid:Number(s.paid)||0,balance:Number(s.balance??((Number(s.net)||0)-(Number(s.paid)||0)))||0,net:Number(s.net)||0,closed:!!s.closed,closedAt:s.closedAt||null,entries,advances:s.advances||[],serviceEntries:s.services||[],days:s.days||[],bg:s.bg||null,shade:Number(s.shade??62),accentMode:s.accentMode||"auto",accent:s.accent||"#72F4FF",historical:true,id:s.id};
}
function formatCutRange(c){
  const a=parseDate(c.weekStart),b=parseDate(c.weekEnd);
  return `${a.getDate()} – ${b.getDate()} de ${b.toLocaleDateString("es-MX",{month:"long",year:"numeric"})}`;
}
function openCutHistory(){
  const modal=$("cutHistoryModal");if(!modal)return;
  modal.classList.remove("hidden");renderCutHistoryList();
  requestAnimationFrame(()=>{ modal.scrollTop=0; const panel=modal.querySelector(".historySlidePanel"); if(panel) panel.scrollTop=0; });
}
function closeCutHistory(){const m=$("cutHistoryModal");if(m)m.classList.add("hidden")}
function renderCutHistoryList(){
  const box=$("cutHistoryBody");if(!box)return;
  const cuts=readWeeklyCuts();
  box.innerHTML=cuts.length?cuts.map(c=>`<article class="cutHistoryItem glass">
    <div class="cutHistoryMain"><div class="eyebrow">CORTE SEMANAL</div><h3>${formatCutRange(c)}</h3><div class="cutHistoryStats"><span>📦 <b>${Number(c.total)||0}</b> paquetes</span><span>💰 <b>${money(c.net)}</b> generado</span><span>💵 ${money(c.rate)}/paq</span><span>💸 <b>${money(c.paid||0)}</b> recibido</span></div>${c.closed?'<div class="closedCutTag">🔒 CORTE CERRADO</div>':''}</div>
    <div class="cutHistoryActions"><button class="glass action" onclick="viewSavedCut('${esc(c.id)}')">👁️ Ver</button><button class="neonBtn action" onclick="shareSavedCut('${esc(c.id)}')">📲 Compartir</button><button class="glass action danger" onclick="deleteSavedCut('${esc(c.id)}')">🗑️</button></div>
  </article>`).join(""):`<div class="historyHint">Aún no tienes cortes guardados. Al compartir un corte se guardará automáticamente.</div>`;
}
window.viewSavedCut=id=>{
  const c=readWeeklyCuts().find(x=>x.id===id);if(!c)return;
  const days=(c.days||[]).map(x=>`<div class="savedDay"><span>${parseDate(x.date).toLocaleDateString("es-MX",{weekday:"short",day:"2-digit",month:"2-digit"})}</span><b>${Number(x.value)||0}</b></div>`).join("");
  $("cutHistoryBody").innerHTML=`<div class="cutDetail glass"><button class="glass backCut" onclick="renderCutHistoryList()">← Volver a cortes</button><div class="eyebrow">CORTE GUARDADO</div><h2>${formatCutRange(c)}</h2><div class="cutDetailHero"><strong>${Number(c.total)||0}</strong><span>paquetes</span><b>${money(c.net)}</b><span>a recibir</span></div><div class="cutDetailGrid"><div><small>Tarifa</small><b>${money(c.rate)}</b></div><div><small>Bruto</small><b>${money(c.gross)}</b></div><div><small>Adelantos</small><b>-${money(c.adv)}</b></div><div><small>Recibido</small><b>${money(c.paid||0)}</b></div><div><small>Pendiente</small><b>${money(c.balance??((Number(c.net)||0)-(Number(c.paid)||0)))}</b></div></div>${c.closed?'<p class="closedCutTag">🔒 Semana cerrada · corte congelado</p>':''}<h3>Resumen diario</h3><div class="savedDays">${days}</div><div class="actions"><button class="glass action danger" onclick="deleteSavedCut('${esc(c.id)}')">🗑️ Eliminar</button><button class="neonBtn action" onclick="shareSavedCut('${esc(c.id)}')">📲 Compartir nuevamente</button></div></div>`;
};
window.deleteSavedCut=id=>{
  const c=readWeeklyCuts().find(x=>x.id===id);if(!c)return;
  if(!confirm(`¿Eliminar el corte del ${formatCutRange(c)}? Esto no borrará tus registros diarios.`))return;
  writeWeeklyCuts(readWeeklyCuts().filter(x=>x.id!==id));renderCutHistoryList();
};
window.shareSavedCut=async id=>{
  const c=readWeeklyCuts().find(x=>x.id===id);if(!c)return;
  const cut=snapshotToCut(c);closeCutHistory();await shareCut(cut);
};



/* ===== v1.28.4 accent persistence/custom picker ===== */
const ACCENT_MODE_KEY="corte_accent_mode";
const ACCENT_COLOR_KEY="corte_accent_color";

function readAccentPrefs(){
  let mode=null,color=null;
  try{
    mode=localStorage.getItem(ACCENT_MODE_KEY);
    color=localStorage.getItem(ACCENT_COLOR_KEY);
  }catch(e){}
  if(mode!=="auto"&&mode!=="preset"&&mode!=="custom")mode=null;
  if(!/^#[0-9a-f]{6}$/i.test(color||""))color=null;
  if(mode)state.settings.accentMode=mode;
  if(color)state.settings.accent=color;
}
function saveAccentPrefs(){
  try{
    localStorage.setItem(ACCENT_MODE_KEY,state.settings.accentMode||"auto");
    localStorage.setItem(ACCENT_COLOR_KEY,state.settings.accent||"#72F4FF");
  }catch(e){}
}
function hexRgb(hex){
  const m=String(hex||"").replace("#","").match(/^([0-9a-f]{6})$/i);
  if(!m)return null;
  const n=parseInt(m[1],16);
  return {r:n>>16,g:(n>>8)&255,b:n&255};
}
function applyAccentDerived(hex){
  const rgb=hexRgb(hex)||{r:114,g:244,b:255};
  const {r,g,b}=rgb;
  const safeHex="#"+[r,g,b].map(x=>Math.round(x).toString(16).padStart(2,"0")).join("");
  document.documentElement.style.setProperty("--accent",safeHex);
  document.documentElement.style.setProperty("--accent-rgb",`${r},${g},${b}`);
  document.documentElement.style.setProperty("--accent-glow",`rgba(${r},${g},${b},.34)`);
  document.documentElement.style.setProperty("--accent-soft",`rgba(${r},${g},${b},.14)`);
  let tag=document.getElementById("runtimeAccentStyle");
  if(!tag){tag=document.createElement("style");tag.id="runtimeAccentStyle";document.head.appendChild(tag)}
  tag.textContent=`
    :root{--accent:${safeHex};--accent-rgb:${r},${g},${b};--cyan:${safeHex}}
    .brandMark,.cube,.hero b,.heroMain .eyebrow,.statsGrid b,.neonCircle,.neonBtn,.shareCut,
    .topIcon,.sectionTitle span,.historyHint strong,.dashboardV27Header small,.dashboardV27CardHead small,
    .dashboardV27Stat strong,.accentSettings label{color:${safeHex}!important}
    .neonBtn,.shareCut,.neonCircle,.topIcon{
      border-color:rgba(${r},${g},${b},.72)!important;
      box-shadow:0 0 24px rgba(${r},${g},${b},.34),inset 0 1px 1px rgba(255,255,255,.52)!important
    }
    .neonBtn{background:linear-gradient(135deg,rgba(${r},${g},${b},.34),rgba(${r},${g},${b},.10))!important}
    .hero b{text-shadow:0 0 28px rgba(${r},${g},${b},.34)!important}
    .bar,.chartBar,.progress i,.progressBar>i,.dashboardV27Day i{
      background:linear-gradient(180deg,${safeHex},rgba(${r},${g},${b},.58))!important;
      box-shadow:0 0 18px rgba(${r},${g},${b},.30)!important
    }
    .accentDot[data-accent="${safeHex}"]{outline:3px solid rgba(255,255,255,.9);outline-offset:3px}
    .dailySummary .dayCell .dash,.dailySummary .dayCell .progress,.dailySummary .dayCell .progress i{background:${safeHex}!important;box-shadow:0 0 12px rgba(${r},${g},${b},.34)!important}
    .dailySummary .dayCell .qty{color:${safeHex}!important;text-shadow:0 0 14px rgba(${r},${g},${b},.34)!important}
  `;
}
function detectAccentFromImage(dataUrl){
  return new Promise(resolve=>{
    if(!dataUrl || !String(dataUrl).startsWith("data:image")) return resolve("#72F4FF");
    const img=new Image();
    img.onload=()=>{
      try{
        const cv=document.createElement("canvas"),ctx=cv.getContext("2d",{willReadFrequently:true});
        cv.width=32;cv.height=32;ctx.drawImage(img,0,0,32,32);
        const d=ctx.getImageData(0,0,32,32).data;
        let r=0,g=0,b=0,n=0;
        for(let i=0;i<d.length;i+=16){r+=d[i];g+=d[i+1];b+=d[i+2];n++}
        r/=n;g/=n;b/=n;
        const max=Math.max(r,g,b),min=Math.min(r,g,b),spread=max-min;
        if(spread<20){r=70;g=215;b=240}
        else if(max===r){g*=.72;b*=.72}
        else if(max===g){r*=.62;b*=.86}
        else {r*=.82;g*=.65}
        const top=Math.max(r,g,b)||1,scale=235/top;
        r=Math.min(255,r*scale);g=Math.min(255,g*scale);b=Math.min(255,b*scale);
        resolve("#"+[r,g,b].map(x=>Math.round(x).toString(16).padStart(2,"0")).join(""));
      }catch(e){resolve("#72F4FF")}
    };
    img.onerror=()=>resolve("#72F4FF");
    img.src=dataUrl;
  });
}
async function applyAccentSettings(){
  readAccentPrefs();
  const s=state.settings||{};
  const mode=s.accentMode||"auto";
  const modeEl=$("accentMode"), colorEl=$("accentColor"), presets=$("accentPresets"), custom=$("customAccentRow");
  if(modeEl)modeEl.value=mode;
  if(colorEl && /^#[0-9a-f]{6}$/i.test(s.accent||"")){
    colorEl.value=s.accent;
    const out=$("accentColorValue"); if(out)out.textContent=s.accent.toUpperCase();
  }
  if(presets)presets.style.display=mode==="preset"?"flex":"none";
  if(custom)custom.style.display=mode==="custom"?"flex":"none";
  if(mode==="auto"){
    const detected=await detectAccentFromImage(s.bg);
    applyAccentDerived(detected);
  }else{
    applyAccentDerived(s.accent||"#72F4FF");
  }
}
function applySettings(){
  const s=state.settings;
  $("shadeRange").value=s.shade;
  $("blurRange").value=s.blur;
  $("transRange").value=s.transparency;
  $("shadeOut").textContent=s.shade+"%";
  $("blurOut").textContent=s.blur+"px";
  $("transOut").textContent=s.transparency+"%";
  $("shade").style.background=`rgba(2,5,16,${s.shade/100})`;
  $("backdrop").style.filter=`blur(${s.blur}px)`;
  $("backdrop").style.backgroundImage=s.bg ? `url("${s.bg}")` : "radial-gradient(circle at 20% 10%,#17285c,#050814 55%,#12051f)";
  document.documentElement.style.setProperty("--drawer-alpha",String(Math.min(.90,Math.max(.10,s.transparency/100))));
  const acrylicFill=1-Math.min(.90,Math.max(.10,s.transparency/100));
  document.documentElement.style.setProperty("--acrylic-fill",String(acrylicFill));
  document.documentElement.style.setProperty("--acrylic-white",String((acrylicFill*.34).toFixed(3)));
  document.documentElement.style.setProperty("--acrylic-mid",String((acrylicFill*.82).toFixed(3)));
  document.documentElement.style.setProperty("--acrylic-dark",String((acrylicFill*.92).toFixed(3)));
  document.documentElement.style.setProperty("--acrylic-accent",String((acrylicFill*.18).toFixed(3)));
  const acrylicRange=$("transRange");
  if(acrylicRange) acrylicRange.style.setProperty("--range-progress",(((Number(s.transparency)-10)/80)*100)+"%");
  applyAccentSettings();
}

function render(){
  const today=dateKey(new Date());
  const start=monday(new Date()), end=sunday(new Date());
  const entries=Object.entries(state.records)
    .filter(([d,v])=>inCurrentWeek(d) && Number.isFinite(Number(v)))
    .sort((a,b)=>a[0].localeCompare(b[0]));

  const total=entries.reduce((sum,[,v])=>sum+Number(v),0);
  let adv=[];
  for(const [d,list] of Object.entries(state.advances)){
    if(inCurrentWeek(d)) for(const item of (Array.isArray(list)?list:[])) adv.push({date:d,...item});
  }
  const advTotal=adv.reduce((sum,x)=>sum+Number(x.amount||0),0);
  const weeklyServices=services.filter(x=>inCurrentWeek(x.date));
  const serviceTotal=weeklyServices.reduce((sum,x)=>sum+Number(x.amount||0),0);
  const currentRate=rateFor(today);

  $("week").textContent="Semana actual";
  $("range").textContent=`Lunes ${start.getDate()} – Domingo ${end.getDate()} de ${end.toLocaleDateString("es-MX",{month:"long",year:"numeric"})}`;
  $("total").textContent=total;
  $("gross").textContent=money(total*currentRate);
  $("rateText").textContent=money(currentRate);
  $("grossDetail").textContent=`${total} × ${money(currentRate)}`;
  $("netDetail").textContent=`${money(total*currentRate)} + ${money(serviceTotal)} servicios − ${money(advTotal)} adelantos`;
  $("footerRange").textContent=`${start.getDate()} – ${end.getDate()} de ${end.toLocaleDateString("es-MX",{month:"long",year:"numeric"})}`;
  $("adv").textContent="-"+money(advTotal);
  $("advCount").textContent=adv.length;
  $("net").textContent=money(total*currentRate+serviceTotal-advTotal);
  $("daysText").textContent=entries.length ? entries.length+" días registrados" : "Sin registros";
  $("curRate").textContent=money(currentRate);
  $("rate").value=currentRate || "";

  const dateInput=$("date");
  dateInput.min=dateKey(start); dateInput.max=dateKey(end);
  // Keep the default registration date in sync with the local calendar day.
  // If the user manually chooses another date, the marker is cleared below
  // and their selection is preserved until they change it again.
  let autoDate="";
  try { autoDate=localStorage.getItem(AUTO_DATE_KEY)||""; } catch(e) {}
  if(!dateInitialized){
    if(!inCurrentWeek(dateInput.value) || !dateInput.value || !autoDate){
      dateInput.value=today;
      try { localStorage.setItem(AUTO_DATE_KEY,today); } catch(e) {}
    } else if(dateInput.value===autoDate && autoDate!==today){
      dateInput.value=today;
      try { localStorage.setItem(AUTO_DATE_KEY,today); } catch(e) {}
    }
    dateInitialized=true;
  } else if(autoDate && dateInput.value===autoDate && autoDate!==today){
    dateInput.value=today;
    try { localStorage.setItem(AUTO_DATE_KEY,today); } catch(e) {}
  } else if(!inCurrentWeek(dateInput.value)){
    dateInput.value=today;
    try { localStorage.setItem(AUTO_DATE_KEY,today); } catch(e) {}
  }
  $("advDate").min=dateKey(start); $("advDate").max=dateKey(end);
  if(!inCurrentWeek($("advDate").value)) $("advDate").value=today;
  updateDateText();

  const daily=$("dailySummary");
  if(daily){
    const labels=["LUN","MAR","MIÉ","JUE","VIE","SÁB","DOM"];
    const cells=[];
    for(let i=0;i<7;i++){
      const dd=new Date(start); dd.setDate(start.getDate()+i);
      const key=dateKey(dd), val=Number(state.records[key]||0);
      const has=Object.prototype.hasOwnProperty.call(state.records,key);
      cells.push(`<button type="button" class="dayCell ${has?"":"empty"}" onclick="openDayActions('${key}')" aria-label="Gestionar ${labels[i]} ${String(dd.getDate()).padStart(2,"0")}/${String(dd.getMonth()+1).padStart(2,"0")}"><div class="dow">${labels[i]}</div><div class="dateNum">${String(dd.getDate()).padStart(2,"0")}/${String(dd.getMonth()+1).padStart(2,"0")}</div><div class="dash"></div><div class="qty">${val}</div><div class="label">paquetes</div></button>`);
    }
    daily.innerHTML=`<div class="dailyGrid">${cells.join("")}</div>`;
  }

  $("advList").innerHTML=adv.length ? adv.map((x,i)=>{
    const dt=parseDate(x.date);
    return `<div class="row"><div class="dateLabel">${esc(x.concept||"Préstamo")}<small>${dt.toLocaleDateString("es-MX",{day:"numeric",month:"long"})}</small></div><div class="rowRight"><b>-${money(x.amount)}</b></div><button class="mini" onclick="delAdv(${i})">🗑️</button></div>`;
  }).join("") : "No hay adelantos.";

  const weeks=[...new Set([...Object.keys(state.records),...Object.keys(state.advances),...services.map(x=>x.date)].map(weekKey))].sort().reverse();
  $("history").innerHTML=weeks.length ? weeks.map(w=>{
    const en=Object.entries(state.records).filter(([d])=>weekKey(d)===w);
    const t=en.reduce((sum,[,v])=>sum+Number(v||0),0);
    const dates=en.map(([d])=>d).sort();
    const serviceDates=services.filter(x=>weekKey(x.date)===w).map(x=>x.date).sort();
    const r=dates.length?rateFor(dates.at(-1)):serviceDates.length?rateFor(serviceDates.at(-1)):0;
    const a=Object.entries(state.advances).filter(([d])=>weekKey(d)===w).reduce((sum,[,list])=>sum+(Array.isArray(list)?list.reduce((z,x)=>z+Number(x.amount||0),0):0),0);
    const sv=services.filter(x=>weekKey(x.date)===w).reduce((z,x)=>z+Number(x.amount||0),0);
    const wd=parseDate(w);
    return `<div class="row"><div class="dateLabel">Semana ${wd.getDate()} – ${new Date(wd.getFullYear(),wd.getMonth(),wd.getDate()+6).getDate()}<small>${money(r)} / paquete · servicios ${money(sv)} · adelantos ${money(a)}</small></div><div class="rowRight"><b>${t} paquetes</b><small>${money(t*r+sv-a)} a recibir</small></div></div>`;
  }).join("") : "Todavía no hay semanas anteriores.";

  applySettings();
}

function updateDateText(){
  const d=parseDate($("date").value);
  if(!Number.isNaN(d.getTime())) $("dateText").textContent="Seleccionado: "+d.toLocaleDateString("es-MX",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
}

$("save").onclick=()=>{
  const date=$("date").value, n=Number($("qty").value);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!inCurrentWeek(date)||!Number.isFinite(n)||n<0){
    alert("Selecciona un día de esta semana (lunes a domingo) y escribe una cantidad válida.");
    return;
  }
  state.records[date]=Math.floor(n);
  if(safeWrite()){ $("qty").value=""; render(); }
};

$("date").onchange=()=>{
  try {
    const autoDate=localStorage.getItem(AUTO_DATE_KEY)||"";
    if($("date").value!==autoDate) localStorage.removeItem(AUTO_DATE_KEY);
  } catch(e) {}
  updateDateText();
};

// Refresh the displayed default day when the app resumes or crosses midnight.
(function(){
  let midnightTimer=null;
  function refreshCalendarDay(){
    try { render(); } catch(e) { console.warn("No se pudo actualizar la fecha del día",e); }
    if(midnightTimer) clearTimeout(midnightTimer);
    const now=new Date();
    const next=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1,0,0,2,0);
    midnightTimer=setTimeout(refreshCalendarDay,Math.max(1000,next-now));
  }
  window.addEventListener("focus",refreshCalendarDay);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshCalendarDay();});
  const now=new Date();
  const next=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1,0,0,2,0);
  midnightTimer=setTimeout(refreshCalendarDay,Math.max(1000,next-now));
})();

/* v1.35 — quick quantity visual controls */
document.querySelectorAll(".quickQtyBtn").forEach(btn=>{
  btn.addEventListener("click",()=>{
    const add=Math.max(0,Math.floor(Number(btn.dataset.qty)||0));
    const input=$("qty"); if(!input)return;
    const current=Math.max(0,Math.floor(Number(input.value)||0));
    input.value=String(current+add);
    input.focus();
    btn.animate?.([{transform:"scale(.92)"},{transform:"scale(1)"}],{duration:180,easing:"cubic-bezier(.2,.8,.2,1)"});
  });
});

$("saveRate").onclick=()=>{
  const n=Number($("rate").value);
  if(!Number.isFinite(n)||n<0){alert("Escribe una tarifa válida.");return;}
  const d=dateKey(new Date());
  state.rate=n;
  const last=state.rateHistory.at(-1);
  if(last && last.date===d) last.rate=n; else state.rateHistory.push({date:d,rate:n});
  if(safeWrite()) render();
};

$("addAdv").onclick=()=>{
  $("advDate").value=dateKey(new Date());
  $("advPanel").classList.remove("hidden");
};
$("cancelAdv").onclick=()=>$("advPanel").classList.add("hidden");

$("saveAdv").onclick=()=>{
  const d=$("advDate").value, amount=Number($("amount").value), concept=$("concept").value.trim()||"Préstamo";
  if(!inCurrentWeek(d)||!Number.isFinite(amount)||amount<=0){alert("Selecciona una fecha de esta semana y un monto válido.");return;}
  state.advances[d]??=[];
  state.advances[d].push({amount,concept});
  if(safeWrite()){ $("amount").value=""; $("concept").value=""; $("advPanel").classList.add("hidden"); render(); }
};

window.delAdv=i=>{
  const items=[];
  for(const [d,list] of Object.entries(state.advances)) if(inCurrentWeek(d)) for(let j=0;j<list.length;j++) items.push({d,j});
  const target=items[i]; if(!target)return;
  if(!confirm("¿Eliminar adelanto?"))return;
  state.advances[target.d].splice(target.j,1);
  if(!state.advances[target.d].length) delete state.advances[target.d];
  if(safeWrite())render();
};

let selectedDay="";
window.openDayActions=d=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
  selectedDay=d;
  const dt=parseDate(d);
  $("dayActionDate").textContent=dt.toLocaleDateString("es-MX",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  $("dayActionQty").textContent=Number(state.records[d]||0);
  $("dayActionPanel").classList.remove("hidden");
};
const closeDayActions=()=>{$("dayActionPanel").classList.add("hidden");selectedDay="";};
$("closeDayAction").onclick=closeDayActions;
$("modifyDay").onclick=()=>{
  if(!selectedDay)return;
  const d=selectedDay;
  closeDayActions();
  window.editDay(d);
};
$("deleteDay").onclick=()=>{
  if(!selectedDay)return;
  const d=selectedDay;
  closeDayActions();
  window.delDay(d);
};

window.editDay=d=>{
  $("editPanel").dataset.date=d;
  $("editQty").value=state.records[d]??0;
  $("editPanel").classList.remove("hidden");
};
$("cancelEdit").onclick=()=>$("editPanel").classList.add("hidden");
$("saveEdit").onclick=()=>{
  const d=$("editPanel").dataset.date,n=Number($("editQty").value);
  if(!d||!inCurrentWeek(d)||!Number.isFinite(n)||n<0)return;
  state.records[d]=Math.floor(n);
  if(safeWrite()){ $("editPanel").classList.add("hidden"); render(); }
};
window.delDay=d=>{
  if(!Object.prototype.hasOwnProperty.call(state.records,d))return;
  if(!confirm("¿Eliminar registro de este día?"))return;
  delete state.records[d];
  if(safeWrite())render();
};

$("reset").onclick=()=>{
  if(!confirm("¿Borrar registros y adelantos de esta semana?"))return;
  for(const d of Object.keys(state.records)) if(inCurrentWeek(d)) delete state.records[d];
  for(const d of Object.keys(state.advances)) if(inCurrentWeek(d)) delete state.advances[d];
  if(safeWrite())render();
};

$("historyToggle").onclick=()=>{
  const x=$("historyWrap"); x.classList.toggle("open");
  $("historyToggle").textContent=x.classList.contains("open")?"⌃":"⌄";
};
$("savedCutsBtn") && $("savedCutsBtn").addEventListener("click",openCutHistory);
// Perfil personalizable: el avatar conserva la función original de abrir cortes.
(function initProfileAvatar(){
  const KEY="corte_paquetes_profile_avatar_v1";
  const image=$("profileAvatarImage"), fallback=$("profileAvatarFallback"), file=$("profileAvatarFile");
  const edit=$("editProfileAvatar"), trigger=$("savedCutsBtn");
  if(!image||!fallback||!file||!edit||!trigger)return;
  const showImage=src=>{image.src=src;image.hidden=false;fallback.hidden=true;trigger.classList.add("hasProfileImage");};
  try{const saved=localStorage.getItem(KEY);if(saved)showImage(saved);}catch(e){}
  edit.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();file.click();});
  file.addEventListener("change",()=>{
    const f=file.files&&file.files[0];if(!f)return;
    if(!f.type.startsWith("image/")){alert("Selecciona una imagen válida.");file.value="";return;}
    const reader=new FileReader();
    reader.onload=()=>{
      const img=new Image();
      img.onload=()=>{
        const canvas=document.createElement("canvas"),max=420,scale=Math.min(1,max/Math.max(img.width,img.height));
        canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
        const ctx=canvas.getContext("2d");ctx.drawImage(img,0,0,canvas.width,canvas.height);
        const data=canvas.toDataURL("image/jpeg",.84);
        try{localStorage.setItem(KEY,data);showImage(data);}catch(err){alert("No se pudo guardar la foto. Prueba con una imagen más pequeña.");}
        file.value="";
      };
      img.onerror=()=>{alert("No se pudo abrir esa imagen.");file.value="";};img.src=reader.result;
    };
    reader.onerror=()=>{alert("No se pudo leer la imagen.");file.value="";};reader.readAsDataURL(f);
  });
})();
$("closeCutHistory").onclick=closeCutHistory;

bindThemes();

$("settingsBtn").onclick=()=>$("setPanel").classList.remove("hidden");
$("closeSet").onclick=()=>$("setPanel").classList.add("hidden");

$("bg").onchange=e=>{
  const f=e.target.files?.[0]; if(!f)return;
  const reader=new FileReader();
  reader.onload=()=>{
    const img=new Image();
    img.onload=()=>{
      const max=1200, scale=Math.min(1,max/img.width);
      const w=Math.max(1,Math.round(img.width*scale)), h=Math.max(1,Math.round(img.height*scale));
      const canvas=document.createElement("canvas"); canvas.width=w; canvas.height=h;
      canvas.getContext("2d").drawImage(img,0,0,w,h);
      state.settings.bg=canvas.toDataURL("image/jpeg",.72);
      if(safeWrite())applySettings();
    };
    img.src=reader.result;
  };
  reader.readAsDataURL(f);
};
$("removeBg").onclick=()=>{state.settings.bg=null;if(safeWrite())applySettings();};
$("shadeRange").oninput=e=>{state.settings.shade=Number(e.target.value);safeWrite();applySettings();};
$("blurRange").oninput=e=>{state.settings.blur=Number(e.target.value);safeWrite();applySettings();};
$("transRange").oninput=e=>{state.settings.transparency=Number(e.target.value);safeWrite();applySettings();};


// ===== Servicios adicionales pagados por servicio =====
function renderServices(){
 const list=$("servicesList"); if(!list)return;
 const week=monday(new Date()), start=dateKey(week), end=dateKey(sunday(new Date()));
 const items=[...services].sort((a,b)=>b.date.localeCompare(a.date));
 const total=items.reduce((a,x)=>a+(Number(x.amount)||0),0);
 $("servicesWeekTotal").textContent=money(total); $("servicesWeekCount").textContent=`${items.length} servicio${items.length===1?"":"s"} esta semana`;
 const monthStart=dateKey(new Date(new Date().getFullYear(),new Date().getMonth(),1)); const monthTotal=services.filter(x=>x.date>=monthStart&&x.date<=dateKey(new Date())).reduce((a,x)=>a+(Number(x.amount)||0),0); $("servicesMonthTotal").textContent=money(monthTotal);
 list.innerHTML=items.length?items.map(x=>`<article class="serviceItem"><div><strong>${esc(x.type||"Otro servicio")}</strong><small>${parseDate(x.date).toLocaleDateString("es-MX",{weekday:"short",day:"numeric",month:"short"})}${x.note?` · ${esc(x.note)}`:""}</small></div><b>${money(x.amount)}</b><div class="serviceActions"><button class="glass mini" onclick="editService('${esc(x.id)}')">✏️</button><button class="glass mini" onclick="deleteService('${esc(x.id)}')">🗑️</button></div></article>`).join(""):"<p class='muted'>Aún no registras servicios esta semana.</p>";
}
function openServices(){ $("servicesPanel").classList.remove("hidden"); renderServices(); $("serviceDate").value=dateKey(new Date()); }
function closeServices(){ $("servicesPanel").classList.add("hidden"); }
function saveService(){
 const date=$("serviceDate").value, type=$("serviceType").value, amount=Number($("serviceAmount").value), note=$("serviceNote").value.trim();
 if(!date||!inCurrentWeek(date)||!Number.isFinite(amount)||amount<=0){alert("Selecciona una fecha de esta semana y escribe un pago válido mayor a cero.");return;}
 services.push({id:`svc_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,date,type,amount,note});
 if(saveServices()){ $("serviceAmount").value="";$("serviceNote").value="";renderServices();render(); }
}
window.editService=id=>{const x=services.find(s=>s.id===id);if(!x)return;const a=prompt("Monto del servicio (MXN):",x.amount);if(a===null)return;const n=Number(a);if(!Number.isFinite(n)||n<=0){alert("Monto inválido.");return;}const note=prompt("Nota del servicio:",x.note||"");if(note===null)return;x.amount=n;x.note=note.trim();if(saveServices()){renderServices();render();}};
window.deleteService=id=>{if(!confirm("¿Eliminar este servicio registrado?"))return;services=services.filter(x=>x.id!==id);if(saveServices()){renderServices();render();}};
$("openServices").onclick=openServices;$("closeServices").onclick=closeServices;$("saveService").onclick=saveService;
$("openPayments").onclick=openPayments;$("closePayments").onclick=closePayments;$("savePayment").onclick=addPayment;$("closeWeekBtn").onclick=closeCurrentWeek;

function currentCutData(){
  const weekStart=paymentWeekStart(),saved=readWeeklyCuts().find(x=>x.weekStart===weekStart);
  if(saved&&saved.closed){
    const frozen=snapshotToCut(saved);
    const payments=readPayments().filter(x=>x.weekStart===weekStart).map(x=>({...x}));
    const paid=payments.reduce((sum,x)=>sum+(Number(x.amount)||0),0);
    frozen.payments=payments;frozen.paid=paid;frozen.balance=Math.max(0,(Number(frozen.net)||0)-paid);
    return frozen;
  }
  return cutDataForRange(monday(new Date()),sunday(new Date()),rateFor(dateKey(new Date())));
}
function paymentWeekStart(){return dateKey(monday(new Date()));}
function renderPaymentPanel(){
  const weekStart=paymentWeekStart(), saved=readWeeklyCuts().find(x=>x.weekStart===weekStart);
  const cut=saved&&saved.closed?snapshotToCut(saved):currentCutData();
  const list=readPayments().filter(x=>x.weekStart===weekStart).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const paid=list.reduce((s,x)=>s+(Number(x.amount)||0),0);
  const balance=Math.max(0,cut.net-paid);
  $("paymentGenerated").textContent=money(cut.net);
  $("paymentReceived").textContent=money(paid);
  $("paymentBalance").textContent=money(balance);
  $("weekClosedStatus").textContent=saved&&saved.closed?"🔒 Semana cerrada":"Semana abierta";
  $("closeWeekBtn").textContent=saved&&saved.closed?"✓ Semana cerrada":"🔒 Cerrar semana";
  $("closeWeekBtn").disabled=!!(saved&&saved.closed);
  $("paymentList").innerHTML=list.length?list.map(x=>`<article class="paymentItem glass"><div><b>${parseDate(x.date).toLocaleDateString("es-MX",{weekday:"long",day:"numeric",month:"short"})}</b><small>${esc(x.note||"Pago recibido")}</small></div><strong>${money(x.amount)}</strong><button class="glass action danger" onclick="deletePayment('${esc(x.id)}')" aria-label="Eliminar pago">×</button></article>`).join(""):`<p class="muted smallText">Aún no registras pagos de esta semana.</p>`;
}
function openPayments(){
  $("paymentDate").value=dateKey(new Date());
  $("paymentAmount").value="";
  $("paymentNote").value="";
  $("paymentsPanel").classList.remove("hidden");
  renderPaymentPanel();
}
function closePayments(){$("paymentsPanel").classList.add("hidden");}
function addPayment(){
  const amount=Number($("paymentAmount").value),date=$("paymentDate").value||dateKey(new Date()),note=$("paymentNote").value.trim();
  if(!Number.isFinite(amount)||amount<=0){alert("Ingresa un monto válido.");return;}
  const weekStart=dateKey(monday(parseDate(date)));
  if(weekStart!==paymentWeekStart()){alert("Registra aquí únicamente pagos de esta semana. Para una semana anterior, abre su corte guardado.");return;}
  const list=readPayments();
  list.push({id:"pay-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),weekStart,date,amount,note});
  if(!writePayments(list))return;
  const closedCut=readWeeklyCuts().find(x=>x.weekStart===weekStart);
  if(closedCut&&closedCut.closed){
    const weekPayments=list.filter(x=>x.weekStart===weekStart);
    const paidTotal=weekPayments.reduce((s,x)=>s+(Number(x.amount)||0),0);
    const updated=readWeeklyCuts().map(x=>x.weekStart===weekStart?{...x,payments:weekPayments,paid:paidTotal,balance:Math.max(0,(Number(x.net)||0)-paidTotal)}:x);
    writeWeeklyCuts(updated);
  }
  $("paymentAmount").value="";$("paymentNote").value="";
  renderPaymentPanel();
}
window.deletePayment=id=>{
  if(!confirm("¿Eliminar este pago registrado?"))return;
  const all=readPayments(),removed=all.find(x=>x.id===id);
  if(!writePayments(all.filter(x=>x.id!==id)))return;
  if(removed){
    const weekStart=removed.weekStart,cut=readWeeklyCuts().find(x=>x.weekStart===weekStart);
    if(cut&&cut.closed){
      const remaining=readPayments().filter(x=>x.weekStart===weekStart),paid=remaining.reduce((s,x)=>s+(Number(x.amount)||0),0);
      writeWeeklyCuts(readWeeklyCuts().map(x=>x.weekStart===weekStart?{...x,payments:remaining,paid,balance:Math.max(0,(Number(x.net)||0)-paid)}:x));
    }
  }
  renderPaymentPanel();
};
function closeCurrentWeek(){
  const weekStart=paymentWeekStart(),existing=readWeeklyCuts().find(x=>x.weekStart===weekStart);
  if(existing&&existing.closed){alert("Esta semana ya está cerrada.");return;}
  if(!confirm("¿Cerrar y guardar el corte de esta semana? Se guardará una fotografía de paquetes, tarifas, servicios, adelantos y pagos. Tus registros diarios no se borrarán."))return;
  const cut=currentCutData();cut.closed=true;cut.closedAt=new Date().toISOString();
  const snap=saveWeeklyCut(cut);
  if(!snap){alert("No se pudo guardar el corte.");return;}
  renderPaymentPanel();
  alert("Semana cerrada y corte guardado. Puedes verlo o compartirlo desde Cortes guardados.");
}
/* v1.42.9 Share Style Studio: 120 diseños */
const SHARE_STYLE_KEY="corte_share_style_v1429";
const SHARE_MOTIFS=[
{id:"aurora",name:"Aurora",pattern:"aurora"},{id:"grid",name:"Grid Tech",pattern:"grid"},{id:"orbit",name:"Órbita",pattern:"orbit"},{id:"stripes",name:"Diagonal",pattern:"stripes"},{id:"dots",name:"Constelación",pattern:"dots"},{id:"wave",name:"Onda",pattern:"wave"},{id:"circuit",name:"Circuito",pattern:"circuit"},{id:"shards",name:"Cristales",pattern:"shards"},{id:"rings",name:"Anillos",pattern:"rings"},{id:"topo",name:"Topografía",pattern:"topo"},{id:"chevron",name:"Chevron",pattern:"chevron"},{id:"frame",name:"Marco editorial",pattern:"frame"}];
const SHARE_PALETTES=[
{id:"ice",name:"Ice Blue",accent:"#67e8f9",secondary:"#a5f3fc",border:"#67e8f9",muted:"#b8d5e8"},{id:"rose",name:"Rose Gold",accent:"#fb7185",secondary:"#fda4af",border:"#fb7185",muted:"#f5c5d0"},{id:"violet",name:"Violet Luxe",accent:"#c084fc",secondary:"#e9d5ff",border:"#c084fc",muted:"#d8c5ef"},{id:"emerald",name:"Emerald",accent:"#34d399",secondary:"#a7f3d0",border:"#34d399",muted:"#b4d8c8"},{id:"gold",name:"Gold Prestige",accent:"#fbbf24",secondary:"#fde68a",border:"#fbbf24",muted:"#e8d7ae"},{id:"red",name:"Crimson",accent:"#fb4b5e",secondary:"#fda4af",border:"#fb4b5e",muted:"#e6b8c0"},{id:"sapphire",name:"Sapphire",accent:"#60a5fa",secondary:"#bfdbfe",border:"#60a5fa",muted:"#b9d2ef"},{id:"orange",name:"Solar Orange",accent:"#fb923c",secondary:"#fed7aa",border:"#fb923c",muted:"#e9c7a7"},{id:"mono",name:"Monochrome",accent:"#e5e7eb",secondary:"#ffffff",border:"#cbd5e1",muted:"#c2c8d2"},{id:"lime",name:"Lime Neon",accent:"#a3e635",secondary:"#d9f99d",border:"#a3e635",muted:"#c7d6a8"}];
const SHARE_STYLES=SHARE_MOTIFS.flatMap((m,mi)=>SHARE_PALETTES.map((p,pi)=>({id:`${m.id}-${p.id}`,name:`${String(mi*10+pi+1).padStart(3,"0")} · ${m.name} / ${p.name}`,motif:m.pattern,palette:p,number:mi*10+pi+1})));
function getShareStyle(){let id="";try{id=localStorage.getItem(SHARE_STYLE_KEY)||"";}catch(e){}return SHARE_STYLES.find(x=>x.id===id)||SHARE_STYLES[0];}
function setShareStyle(id){const s=SHARE_STYLES.find(x=>x.id===id)||SHARE_STYLES[0];try{localStorage.setItem(SHARE_STYLE_KEY,s.id);}catch(e){}return s;}
function drawShareMotif(ctx,W,H,style){const p=style.palette,c=p.accent;ctx.save();ctx.globalAlpha=.22;ctx.strokeStyle=c;ctx.fillStyle=c;ctx.lineWidth=2;const line=(x1,y1,x2,y2)=>{ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();};switch(style.motif){
case"aurora":{let g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,c+"55");g.addColorStop(.5,"transparent");g.addColorStop(1,p.secondary+"22");ctx.fillStyle=g;ctx.fillRect(0,0,W,H);for(let i=0;i<5;i++){ctx.beginPath();ctx.ellipse(W*.78,H*.12,W*.34,35+i*8,-.35,0,Math.PI*2);ctx.stroke();}break;}
case"grid":for(let x=0;x<W;x+=48)line(x,0,x,H);for(let y=0;y<H;y+=48)line(0,y,W,y);break;
case"orbit":for(let i=0;i<6;i++){ctx.beginPath();ctx.ellipse(W*.84,H*.14,70+i*28,35+i*19,-.55,0,Math.PI*2);ctx.stroke();}break;
case"stripes":for(let i=-H;i<W;i+=38)line(i,0,i+H,H);break;
case"dots":for(let y=24;y<H;y+=30)for(let x=24;x<W;x+=30){ctx.beginPath();ctx.arc(x,y,2.2,0,Math.PI*2);ctx.fill();}break;
case"wave":for(let k=0;k<7;k++){ctx.beginPath();for(let x=0;x<=W;x+=12){let y=H*.15+k*22+Math.sin(x/80+k*.6)*28;if(!x)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();}break;
case"circuit":for(let i=0;i<13;i++){let x=(i%4)*W*.28+W*.06,y=Math.floor(i/4)*H*.17+H*.06;line(x,y,x+65,y);line(x+65,y,x+65,y+36);line(x+65,y+36,x+105,y+36);}break;
case"shards":for(let i=0;i<18;i++){let x=(i*137)%W,y=(i*211)%H;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+40+(i%4)*18,y+20);ctx.lineTo(x+10,y+65+(i%3)*20);ctx.closePath();ctx.stroke();}break;
case"rings":for(let i=0;i<11;i++){ctx.beginPath();ctx.arc(W*.85,H*.18,25+i*23,0,Math.PI*2);ctx.stroke();}break;
case"topo":for(let i=0;i<13;i++){ctx.beginPath();ctx.ellipse(W*.8,H*.17,60+i*22,25+i*12,(i%3)*.2,0,Math.PI*2);ctx.stroke();}break;
case"chevron":for(let y=0;y<H;y+=70){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W*.13,y+35);ctx.lineTo(0,y+70);ctx.moveTo(W*.87,y);ctx.lineTo(W,y+35);ctx.lineTo(W*.87,y+70);ctx.stroke();}break;
case"frame":for(let i=0;i<5;i++)ctx.strokeRect(22+i*12,22+i*12,W-44-i*24,H-44-i*24);line(60,190,W-60,190);break;
}ctx.globalAlpha=.75;ctx.fillRect(W-78,42,36,5);ctx.fillRect(W-78,54,22,5);ctx.restore();}
function populateShareStylePicker(){const sel=$("shareStyleSelect");if(!sel)return;if(sel.options.length===SHARE_STYLES.length)return;sel.innerHTML=SHARE_MOTIFS.map(m=>`<optgroup label="${esc(m.name)}">${SHARE_STYLES.filter(s=>s.motif===m.pattern).map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join("")}</optgroup>`).join("");sel.value=getShareStyle().id;$("shareStyleCount").textContent=`${SHARE_STYLES.length} diseños · 12 composiciones × 10 paletas`;}

function rr(ctx,x,y,w,h,r){const q=Math.min(r,w/2,h/2);ctx.beginPath();ctx.moveTo(x+q,y);ctx.arcTo(x+w,y,x+w,y+h,q);ctx.arcTo(x+w,y+h,x,y+h,q);ctx.arcTo(x,y+h,x,y,q);ctx.arcTo(x,y,x+w,y,q);ctx.closePath()}
function dg(ctx,x,y,w,h,r=28){
  const shareTheme=getTheme();
  const shareAccent=(EXTRA_THEME_META[shareTheme]?.color)||(window.__activeCutShareStyle||getShareStyle()).palette.accent;
  const overlayBorderThemes=["overlayRose","overlayViolet","overlayMagenta","overlayMinimal","overlayRed","overlaySilver","overlayPurpleWhite","overlayCyberWave","overlayInferno","overlayFrame"];
  const shareBorder=(window.__activeCutShareStyle||getShareStyle()).palette.border;
  const angularThemes=["angular","hex","hexPro","industrial"];
  // IMPORTANTE: el blur se aplica únicamente al fondo capturado ANTES de
  // dibujar los cajones. Nunca hacemos drawImage() del canvas sobre sí mismo.
  const q=Math.min(r,w/2,h/2);
  const path=()=>{
    ctx.beginPath();
    const extraMeta=EXTRA_THEME_META[shareTheme];
    if(extraMeta && extraMeta.kind==="hex"){
      ctx.moveTo(x+w*.10,y);ctx.lineTo(x+w*.90,y);ctx.lineTo(x+w,y+h*.22);ctx.lineTo(x+w,y+h*.78);ctx.lineTo(x+w*.90,y+h);ctx.lineTo(x+w*.10,y+h);ctx.lineTo(x,y+h*.78);ctx.lineTo(x,y+h*.22);ctx.closePath();
    }else if(extraMeta && ["hud","edge","pixel","metal","circuit"].includes(extraMeta.kind)){
      ctx.moveTo(x+q*.45,y);ctx.lineTo(x+w-q*.45,y);ctx.lineTo(x+w,y+q*.45);ctx.lineTo(x+w,y+h-q*.45);ctx.lineTo(x+w-q*.45,y+h);ctx.lineTo(x+q*.45,y+h);ctx.lineTo(x,y+h-q*.45);ctx.lineTo(x,y+q*.45);ctx.closePath();
    }else if(extraMeta && extraMeta.kind==="matte"){
      ctx.rect(x,y,w,h);
    }else if(extraMeta && ["bubble","crystal","prism","wave"].includes(extraMeta.kind)){
      ctx.moveTo(x+w*.12,y);ctx.bezierCurveTo(x+w*.45,y-8,x+w*.88,y-3,x+w,y+h*.20);ctx.lineTo(x+w,y+h*.72);ctx.bezierCurveTo(x+w*.95,y+h*1.08,x+w*.15,y+h*1.04,x,y+h*.72);ctx.lineTo(x,y+h*.25);ctx.closePath();
    }else if(shareTheme==="hex"){
      ctx.moveTo(x+w*.10,y);ctx.lineTo(x+w*.90,y);ctx.lineTo(x+w,y+h*.22);ctx.lineTo(x+w,y+h*.78);ctx.lineTo(x+w*.90,y+h);ctx.lineTo(x+w*.10,y+h);ctx.lineTo(x,y+h*.78);ctx.lineTo(x,y+h*.22);ctx.closePath();
    }else if(shareTheme==="angular"){
      ctx.moveTo(x,y+q*.45);ctx.lineTo(x+q*.45,y);ctx.lineTo(x+w-q*.5,y);ctx.lineTo(x+w,y+q*.5);ctx.lineTo(x+w,y+h-q*.5);ctx.lineTo(x+w-q*.5,y+h);ctx.lineTo(x+q*.45,y+h);ctx.lineTo(x,y+h-q*.45);ctx.closePath();
    }else if(shareTheme==="crystal"||shareTheme==="carousel"){
      ctx.moveTo(x+w*.12,y);ctx.bezierCurveTo(x+w*.45,y-8,x+w*.88,y-3,x+w,y+h*.20);ctx.lineTo(x+w,y+h*.72);ctx.bezierCurveTo(x+w*.95,y+h*1.08,x+w*.15,y+h*1.04,x,y+h*.72);ctx.lineTo(x,y+h*.25);ctx.bezierCurveTo(x+w*.02,y+h*.08,x+w*.06,y+h*.03,x+w*.12,y);ctx.closePath();
    }else if(shareTheme==="matte"){
      ctx.rect(x,y,w,h);
    }else if(shareTheme==="timeline"){
      ctx.moveTo(x+8,y);ctx.lineTo(x+w,y);ctx.lineTo(x+w,y+h);ctx.lineTo(x+8,y+h);ctx.closePath();
    }else if(shareTheme==="game"){
      ctx.moveTo(x+q,y);ctx.lineTo(x+w-q,y);ctx.lineTo(x+w,y+q);ctx.lineTo(x+w,y+h-q);ctx.lineTo(x+w-q,y+h);ctx.lineTo(x+q,y+h);ctx.lineTo(x,y+h-q);ctx.lineTo(x,y+q);ctx.closePath();
    }else{
      ctx.moveTo(x+q,y);ctx.arcTo(x+w,y,x+w,y+h,q);ctx.arcTo(x+w,y+h,x,y+h,q);ctx.arcTo(x,y+h,x,y,q);ctx.arcTo(x,y,x+w,y,q);ctx.closePath();
    }
  };

  ctx.save();
  path();
  ctx.clip();

  if(window.__shareGlassSource){
    ctx.save();
    ctx.filter="blur(14px)";
    ctx.drawImage(
      window.__shareGlassSource,
      0,0,window.__shareGlassW*window.__shareGlassScale,window.__shareGlassH*window.__shareGlassScale,
      0,0,window.__shareGlassW,window.__shareGlassH
    );
    ctx.filter="none";
    ctx.restore();
  }

  // Material Liquid Glass: aproximadamente 25% de transparencia.
  const g=ctx.createLinearGradient(x,y,x+w,y+h);
  if(shareTheme==="cyberpunk"||shareTheme==="angular"){
    g.addColorStop(0,"rgba(255,25,72,.25)");
    g.addColorStop(.45,"rgba(90,10,45,.20)");
    g.addColorStop(1,"rgba(5,3,18,.82)");
  }else if(shareTheme==="hex"||shareTheme==="map"){
    g.addColorStop(0,"rgba(0,225,255,.22)");g.addColorStop(.5,"rgba(8,35,75,.24)");g.addColorStop(1,"rgba(3,9,25,.82)");
  }else if(shareTheme==="matte"){
    g.addColorStop(0,"rgba(255,255,255,.94)");g.addColorStop(.5,"rgba(239,246,255,.96)");g.addColorStop(1,"rgba(222,233,249,.98)");
  }else if(shareTheme==="timeline"){
    g.addColorStop(0,"rgba(255,255,255,.96)");g.addColorStop(.5,"rgba(235,244,255,.96)");g.addColorStop(1,"rgba(218,234,255,.98)");
  }else if(shareTheme==="game"){
    g.addColorStop(0,"rgba(255,170,40,.22)");g.addColorStop(.45,"rgba(90,25,100,.28)");g.addColorStop(1,"rgba(13,7,35,.84)");
  }else if(shareTheme==="luxury"){
    g.addColorStop(0,"rgba(215,166,58,.13)");
    g.addColorStop(.45,"rgba(255,255,255,.06)");
    g.addColorStop(1,"rgba(18,10,3,.72)");
  }else{
    g.addColorStop(0,"rgba(255,255,255,.18)");
    g.addColorStop(.45,"rgba(255,255,255,.10)");
    g.addColorStop(1,"rgba(8,18,38,.58)");
  }
  ctx.fillStyle=g;
  ctx.fillRect(x,y,w,h);

  // Sutil velo oscuro para que los textos sigan siendo legibles.
  const shade=ctx.createLinearGradient(0,y,0,y+h);
  shade.addColorStop(0,"rgba(5,12,26,.08)");
  shade.addColorStop(1,"rgba(5,12,26,.20)");
  ctx.fillStyle=(shareTheme==="cyberpunk"||shareTheme==="angular"||shareTheme==="hex"||shareTheme==="map"||shareTheme==="game")?(shareTheme==="game"?"rgba(13,7,35,.70)":"rgba(8,4,20,.68)"):shareTheme==="luxury"?"rgba(18,12,5,.76)":(shareTheme==="matte"||shareTheme==="timeline")?"rgba(255,255,255,.05)":shade;
  ctx.fillRect(x,y,w,h);
  ctx.restore();

  // Borde, brillo superior y reflejo interno.
  ctx.save();
  path();
  ctx.strokeStyle=shareBorder;
  ctx.lineWidth=2;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x+30,y+1);
  ctx.lineTo(x+w-30,y+1);
  ctx.strokeStyle="rgba(255,255,255,.72)";
  ctx.lineWidth=2;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x+22,y+q);
  ctx.lineTo(x+22,y+h-q);
  ctx.strokeStyle="rgba(255,255,255,.10)";
  ctx.lineWidth=1;
  ctx.stroke();
  ctx.restore();
}
function fit(ctx,text,max,size){let s=size;ctx.font=`900 ${s}px system-ui,sans-serif`;while(ctx.measureText(text).width>max&&s>14){s--;ctx.font=`900 ${s}px system-ui,sans-serif`}return s}
async function loadShareWallpaper(preferred){
  const candidates=[];
  if(preferred && String(preferred).startsWith("data:image")) candidates.push(preferred);
  if(state?.settings?.bg && String(state.settings.bg).startsWith("data:image") && !candidates.includes(state.settings.bg)) candidates.push(state.settings.bg);
  try{
    const backdrop=$("backdrop");
    const css=getComputedStyle(backdrop);
    const match=String(css.backgroundImage||"").match(/url\(["']?(.*?)["']?\)/);
    if(match && match[1] && !/^data:,?$/.test(match[1]) && !/^radial-gradient|^linear-gradient/.test(match[1])){
      const url=match[1].replace(/\\"/g,'"').replace(/\\'/g,"'");
      if(url.startsWith("data:image")) candidates.push(url);
    }
  }catch(e){}
  for(const src of candidates){
    try{
      const img=await new Promise((resolve,reject)=>{
        const im=new Image();
        im.onload=()=>resolve(im); im.onerror=reject; im.src=src;
      });
      return img;
    }catch(e){}
  }
  return null;
}

async function renderShareImage(cut=null){
  const d=cut||currentCutData(), canvas=$("shareCanvas"), W=1080, H=1510;
  const scale=Math.min(3,Math.max(2,devicePixelRatio||2));
  canvas.width=W*scale; canvas.height=H*scale;
  const ctx=canvas.getContext("2d"); ctx.scale(scale,scale);

  // 1) Wallpaper real de la app. Primero usa el guardado; si no está disponible,
  // recupera el mismo dataURL que está renderizado actualmente en #backdrop.
  const shareShade=Number(d.shade??state.settings.shade??62);
  // Resolver tema/acento ANTES de construir el wallpaper compartido.
  // v1.34.5: evita el ReferenceError que impedía abrir/compartir la imagen.
  const theme=getTheme();
  const shareStyle=getShareStyle();window.__activeCutShareStyle=shareStyle;
  const accent=(EXTRA_THEME_META[theme]?.color)||shareStyle.palette.accent;
  const rgb=hexRgb(accent)||{r:103,g:232,b:249};
  const accentRgb=`${rgb.r},${rgb.g},${rgb.b}`;
  const isCyber=theme==="cyberpunk", isLuxury=theme==="luxury";
  const img=await loadShareWallpaper(d.bg||state.settings.bg);
  if(img){
    const sc=Math.max(W/img.width,H/img.height), iw=img.width*sc, ih=img.height*sc;
    ctx.drawImage(img,(W-iw)/2,(H-ih)/2,iw,ih);
    // Mantener el wallpaper visible: el velo es configurable y nunca reemplaza la imagen.
    const shadeAlpha=Math.min(.72,Math.max(.08,shareShade/100));
    ctx.fillStyle=`rgba(2,5,16,${shadeAlpha})`; ctx.fillRect(0,0,W,H);
    const veil=ctx.createLinearGradient(0,0,W,H);
    if(isCyber){ veil.addColorStop(0,"rgba(255,0,180,.08)"); veil.addColorStop(1,"rgba(0,220,255,.08)"); }
    else if(isLuxury){ veil.addColorStop(0,"rgba(215,166,58,.07)"); veil.addColorStop(1,"rgba(80,45,8,.08)"); }
    else { veil.addColorStop(0,`rgba(${accentRgb},.045)`); veil.addColorStop(1,`rgba(${accentRgb},.06)`); }
    ctx.fillStyle=veil; ctx.fillRect(0,0,W,H);
  }else{
    // Solo usamos un fondo sólido si realmente no existe ningún wallpaper disponible.
    const bg=ctx.createLinearGradient(0,0,W,H);
    bg.addColorStop(0,"#0b1730");bg.addColorStop(.5,"#07101f");bg.addColorStop(1,"#160a2a");
    ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
  }

  // Motivo ornamental exclusivo del diseño elegido; el fondo personalizado permanece visible.
  drawShareMotif(ctx,W,H,shareStyle);

  // Captura del fondo antes de los cristales: cada cajón tendrá blur SOLO de lo que hay debajo.
  const glassSource=document.createElement("canvas");
  glassSource.width=canvas.width;glassSource.height=canvas.height;
  glassSource.getContext("2d").drawImage(canvas,0,0);
  window.__shareGlassSource=glassSource;
  window.__shareGlassW=W;window.__shareGlassH=H;window.__shareGlassScale=scale;

  const isLight=(theme==="matte"||theme==="timeline"||theme==="timelinePro"||theme==="editorial");
  const white=isLight?"#10213b":isLuxury?"#fffaf0":"#f8fbff";
  const cyan=shareStyle.palette.accent;
  const mint=shareStyle.palette.secondary;
  const muted=shareStyle.palette.muted;
  const secondary=shareStyle.palette.accent;
  const cardFill=isLight?"rgba(255,255,255,.86)":isCyber||theme==="angular"?"rgba(10,5,24,.68)":isLuxury?"rgba(16,12,7,.72)":"rgba(255,255,255,.10)";
  const cardBorder=shareStyle.palette.border;
  const glow=`rgba(${accentRgb},.42)`;
  const text=(s,x,y,size,weight="700",color=white)=>{
    ctx.fillStyle=color;ctx.font=`${weight} ${size}px system-ui,-apple-system,sans-serif`;ctx.fillText(s,x,y);
  };
  const moneyFit=(value,max,size)=>fit(ctx,value,max,size);

  // Header — igual a la composición premium del mockup.
  text("CORTE DE PAQUETES",55,63,20,"900",cyan);
  text("Corte semanal",55,112,42,"850",white);
  text(`${d.start.getDate()} – ${d.end.getDate()} de ${d.end.toLocaleDateString("es-MX",{month:"long",year:"numeric"})}`,55,148,19,"500",muted);
  const themeLabels={glass:"GLASS iOS PREMIUM",cyberpunk:"CYBERPUNK PRO",luxury:"DARK LUXURY",crystal:"CRISTAL FLUIDO",angular:"CYBERPUNK ANGULAR",matte:"MINIMALISTA MATE",map:"MAPA PROTAGONISTA",carousel:"TARJETAS DESLIZABLES",sidebar:"PANEL LATERAL",central:"TARJETA GRANDE CENTRAL",timeline:"TIMELINE VERTICAL",hex:"HEXAGONAL MODULAR",game:"TARJETA DE JUEGO",sidebarCrystal:"MENÚ LATERAL CRISTAL",oval:"TARJETAS OVALADAS",hexPro:"HEXAGONAL PRO",layered:"CRISTAL EN CAPAS",mapPro:"MAPA PROTAGONISTA X",carouselPro:"CARRUSEL EXPANDIBLE",timelinePro:"TIMELINE OPERATIVO",organic:"ORGÁNICO LÍQUIDO",editorial:"EDITORIAL",industrial:"INDUSTRIAL"};
  const themeLabel=`STYLE ${String(shareStyle.number).padStart(3,"0")} · ${shareStyle.name.split(" · ")[1]||shareStyle.name}`;
  text(themeLabel,55,174,13,"800",secondary);

  // Botón compartir visual en la tarjeta exportada.
  dg(ctx,930,28,100,90,25);
  ctx.save();ctx.strokeStyle=cyan;ctx.lineWidth=4;ctx.lineCap="round";ctx.lineJoin="round";
  ctx.beginPath();ctx.moveTo(980,91);ctx.lineTo(980,48);ctx.moveTo(980,48);ctx.lineTo(966,62);ctx.moveTo(980,48);ctx.lineTo(994,62);ctx.moveTo(958,71);ctx.lineTo(958,97);ctx.quadraticCurveTo(958,103,964,103);ctx.lineTo(996,103);ctx.quadraticCurveTo(1002,103,1002,97);ctx.lineTo(1002,71);ctx.stroke();ctx.restore();

  // Paquetes — tarjeta ancha rectangular.
  dg(ctx,42,188,996,245,27);
  text("PAQUETES ENTREGADOS",76,238,17,"900",cyan);
  text(String(d.total),76,328,92,"900",white);
  text(`${d.entries.length} días registrados`,76,371,19,"500",muted);

  // Divisor y tarjeta de tarifa.
  ctx.strokeStyle="rgba(255,255,255,.18)";ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(600,236);ctx.lineTo(600,397);ctx.stroke();
  dg(ctx,650,272,78,78,20);
  // package icon
  ctx.save();ctx.strokeStyle="#dce8f5";ctx.lineWidth=2.2;ctx.lineJoin="round";
  ctx.beginPath();ctx.moveTo(669,294);ctx.lineTo(689,284);ctx.lineTo(709,294);ctx.lineTo(689,304);ctx.closePath();
  ctx.moveTo(669,294);ctx.lineTo(669,317);ctx.lineTo(689,328);ctx.lineTo(709,317);ctx.lineTo(709,294);
  ctx.moveTo(689,304);ctx.lineTo(689,328);ctx.stroke();ctx.restore();
  text(money(d.rate),755,313,30,"800",white);
  text("por paquete",755,343,18,"500",muted);

  // Dos tarjetas métricas.
  dg(ctx,42,455,478,190,25); dg(ctx,560,455,478,190,25);
  dg(ctx,80,520,65,65,18); dg(ctx,596,520,65,65,18);

  // Ganancia icon.
  ctx.save();ctx.strokeStyle=accent;ctx.lineWidth=2.8;ctx.lineCap="round";ctx.lineJoin="round";
  ctx.beginPath();ctx.moveTo(98,568);ctx.lineTo(108,558);ctx.lineTo(116,563);ctx.lineTo(130,545);ctx.moveTo(99,574);ctx.lineTo(99,548);ctx.moveTo(99,574);ctx.lineTo(132,574);ctx.stroke();ctx.restore();
  text("GANANCIA BRUTA",170,505,17,"900",cyan);
  text(money(d.gross),170,564,moneyFit(money(d.gross),300,42),"900",white);
  text(`${d.total} × ${money(d.rate)}`,170,603,18,"500",muted);

  // Wallet icon.
  ctx.save();ctx.strokeStyle=secondary;ctx.lineWidth=2.5;ctx.lineJoin="round";
  ctx.beginPath();ctx.roundRect(613,539,35,27,5);ctx.stroke();
  ctx.beginPath();ctx.moveTo(613,546);ctx.lineTo(646,546);ctx.quadraticCurveTo(655,546,655,554);ctx.lineTo(646,554);ctx.stroke();
  ctx.beginPath();ctx.arc(645,554,2,0,Math.PI*2);ctx.fillStyle=secondary;ctx.fill();ctx.restore();
  text("ADELANTOS / PRÉSTAMOS",685,505,17,"900",cyan);
  text("-"+money(d.adv),685,564,moneyFit("-"+money(d.adv),300,42),"900",white);
  text(`${d.advances.length} registro${d.advances.length===1?"":"s"}`,685,603,18,"500",muted);

  // Total.
  dg(ctx,42,678,996,220,27);
  text("TOTAL A RECIBIR",76,727,18,"900",cyan);
  text(money(d.net),76,814,moneyFit(money(d.net),600,66),"900",mint);
  text(`${money(d.gross)} + ${money(d.serviceTotal||0)} servicios − ${money(d.adv)} adelantos`,76,852,18,"500",muted);
  text(`SERVICIOS EXTRA  +${money(d.serviceTotal||0)}`,76,875,16,"800",secondary);

  // Share button inside the total card.
  dg(ctx,716,770,280,72,18);
  ctx.save();ctx.strokeStyle=cyan;ctx.lineWidth=2.5;ctx.lineCap="round";ctx.lineJoin="round";
  ctx.beginPath();ctx.moveTo(752,817);ctx.lineTo(752,786);ctx.moveTo(752,786);ctx.lineTo(741,797);ctx.moveTo(752,786);ctx.lineTo(763,797);ctx.moveTo(737,801);ctx.lineTo(737,824);ctx.quadraticCurveTo(737,830,743,830);ctx.lineTo(775,830);ctx.quadraticCurveTo(781,830,781,824);ctx.lineTo(781,801);ctx.stroke();ctx.restore();
  text("Compartir corte",798,815,17,"800",cyan);

  // Servicios extra: detalle destacado para que se identifique cada pago y su nota.
  const serviceRows=(d.serviceEntries||d.services||[]).slice().sort((a,b)=>a.date.localeCompare(b.date));
  dg(ctx,42,925,996,190,25);
  text(`SERVICIOS ADICIONALES${serviceRows.length?` · ${serviceRows.length}`:""}`,76,968,18,"900",cyan);
  text(`TOTAL SERVICIOS  +${money(d.serviceTotal||0)}`,690,968,18,"900",mint);
  if(serviceRows.length){
    const shown=serviceRows.slice(0,3);
    shown.forEach((svc,i)=>{
      const yy=1007+i*36;
      const dt=parseDate(svc.date);
      const dayLabel=dt.toLocaleDateString("es-MX",{weekday:"long",day:"numeric",month:"short"}).toUpperCase();
      dg(ctx,70,yy-22,940,30,10);
      text(dayLabel,88,yy,15,"850",white);
      text(money(svc.amount),790,yy,17,"900",mint);
      if(svc.note){
        const note=String(svc.note).length>58?String(svc.note).slice(0,55)+"…":String(svc.note);
        text(note,310,yy,14,"500",muted);
      }
    });
    if(serviceRows.length>3) text(`Se muestran los 3 primeros · ${serviceRows.length-3} más`,88,1087,13,"600",muted);
  }else{
    text("Sin servicios adicionales registrados esta semana",88,1030,17,"500",muted);
  }
  text(`RECIBIDO  ${money(d.paid||0)}`,76,1100,15,"800",mint);
  text(`PENDIENTE  ${money(d.balance??Math.max(0,(d.net||0)-(d.paid||0)))}`,610,1100,15,"800",white);

  // Resumen diario — siempre 7 días lunes a domingo.
  dg(ctx,42,1130,996,278,25);
  text("RESUMEN DIARIO",76,1175,17,"900",cyan);
  const labels=["LUN","MAR","MIÉ","JUE","VIE","SÁB","DOM"];
  const gap=13, cellW=116, cellH=185, x0=72, y0=1200;
  for(let i=0;i<7;i++){
    const dt=new Date(d.start);dt.setDate(d.start.getDate()+i);
    const dayData=d.days?.[i];
    const val=Number(dayData?.value ?? state.records[dateKey(dt)] ?? 0);
    dg(ctx,x0+i*(cellW+gap),y0,cellW,cellH,18);
    text(labels[i],x0+i*(cellW+gap)+31,y0+37,14,"800",white);
    text(`${String(dt.getDate()).padStart(2,"0")}/${String(dt.getMonth()+1).padStart(2,"0")}`,x0+i*(cellW+gap)+30,y0+61,12,"500",muted);
    ctx.fillStyle=accent;ctx.shadowColor=glow;ctx.shadowBlur=8;ctx.fillRect(x0+i*(cellW+gap)+40,y0+78,36,3);ctx.shadowBlur=0;
    text(String(val),x0+i*(cellW+gap)+36,y0+126,26,"900",white);
    text("paquetes",x0+i*(cellW+gap)+25,y0+151,11,"500",muted);
  }

  // Footer.
  dg(ctx,42,1428,996,75,18);
  text("▣",76,1474,23,"500","#dce8f5");
  text("Corte semanal: lunes a domingo",112,1471,16,"600",white);
  text("◷",645,1474,22,"500","#dce8f5");
  const now=new Date();
  text(`Generado: ${now.toLocaleDateString("es-MX",{day:"numeric",month:"long"})}, ${now.toLocaleTimeString("es-MX",{hour:"2-digit",minute:"2-digit"})}`,680,1471,14,"500",white);
  text(`Corte de Paquetes • ${themeLabel}`,55,1500,13,"500","rgba(255,255,255,.50)");

  return new Promise(resolve=>canvas.toBlob(resolve,"image/png",1));
}
async function shareCut(cut=null){
  if(!cut){cut=currentCutData();saveWeeklyCut(cut);}
  window.__shareCurrentCut=cut;
  populateShareStylePicker();
  $("shareStyleSelect").value=getShareStyle().id;
  $("sharePanel").classList.remove("hidden");
  await renderShareImage(cut);
}
async function shareCurrentStyle(){
  const cut=window.__shareCurrentCut||currentCutData();
  const blob=await renderShareImage(cut);if(!blob)return;
  const file=new File([blob],"corte-de-paquetes.png",{type:"image/png"});
  if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){
    try{await navigator.share({title:"Corte de Paquetes",text:`Corte semanal ${dateKey(cut.start)} – ${dateKey(cut.end)}.`,files:[file]});return;}
    catch(e){if(e.name==="AbortError")return;}
  }
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="corte-de-paquetes.png";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$("shareCut").onclick=()=>shareCut();
$("shareTop").onclick=()=>shareCut();$("closeShare").onclick=()=>$("sharePanel").classList.add("hidden");$("nativeShare").onclick=shareCurrentStyle;
$("shareStyleSelect").onchange=async e=>{setShareStyle(e.target.value);await renderShareImage(window.__shareCurrentCut||currentCutData());};
$("shareStyleSurprise").onclick=async()=>{const current=getShareStyle(),pool=SHARE_STYLES.filter(s=>s.id!==current.id);const next=pool[Math.floor(Math.random()*pool.length)];setShareStyle(next.id);$("shareStyleSelect").value=next.id;await renderShareImage(window.__shareCurrentCut||currentCutData());};
$("downloadShare").onclick=async()=>{const blob=await renderShareImage(window.__shareCurrentCut||currentCutData());if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="corte-de-paquetes.png";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};

if("serviceWorker" in navigator){
  navigator.serviceWorker.register("./sw.js?v=1.42.4").then(r=>r.update()).catch(()=>{});
}
archiveCompletedWeeks();
render();

// v1.31: subtle wallpaper depth effect on touch/mouse.
(function(){
  const bg=document.getElementById("backdrop");
  if(!bg)return;
  let raf=0;
  const move=(x,y)=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{
    const dx=(x/window.innerWidth-.5)*-7, dy=(y/window.innerHeight-.5)*-5;
    bg.style.transform=`scale(1.035) translate3d(${dx}px,${dy}px,0)`;
  })};
  window.addEventListener("pointermove",e=>move(e.clientX,e.clientY),{passive:true});
  window.addEventListener("pointerleave",()=>{bg.style.transform=""},{passive:true});
})();
})();

/* ===== v1.27 Dashboard rebuilt: isolated controller ===== */
(function(){
  const GOAL_KEY="weeklyGoal";
  const $v27=id=>document.getElementById(id);
  const getGoal=()=>Math.max(1,Number(localStorage.getItem(GOAL_KEY)||400));

  function open(){
    const modal=$v27("dashboardModalV27");
    if(!modal)return;
    modal.hidden=false;
    modal.classList.add("show");
    render();
  }
  function close(){
    const modal=$v27("dashboardModalV27");
    if(!modal)return;
    modal.classList.remove("show");
    modal.hidden=true;
  }
  function render(){
    const modal=$v27("dashboardModalV27");
    if(!modal)return;

    // Read the same persistent database used by the app, independently of
    // the in-memory scope. This makes the Dashboard immune to state-scope issues.
    let db=null;
    try{ db=JSON.parse(localStorage.getItem("corte_paquetes_data")||"null"); }catch(e){}
    if(!db || typeof db!=="object") db={records:{},rate:0,rateHistory:[],advances:{}};
    const records=(db.records && typeof db.records==="object")?db.records:{};

    const now=new Date();
    const weekStart=new Date(now); weekStart.setHours(0,0,0,0);
    weekStart.setDate(weekStart.getDate()-((weekStart.getDay()+6)%7));
    const weekEnd=new Date(weekStart); weekEnd.setDate(weekStart.getDate()+6); weekEnd.setHours(23,59,59,999);
    const keyOf=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    const parseKey=s=>{
      if(!/^\d{4}-\d{2}-\d{2}$/.test(String(s||"")))return null;
      const [y,m,d]=s.split("-").map(Number); return new Date(y,m-1,d);
    };
    const inWeek=s=>{
      const d=parseKey(s); return d && d>=weekStart && d<=weekEnd;
    };

    const rateHistory=Array.isArray(db.rateHistory)?db.rateHistory:[];
    let rate=Number(db.rate)||0;
    const todayKey=keyOf(now);
    for(const r of rateHistory){
      if(r && String(r.date)<=todayKey) rate=Number(r.rate)||rate;
    }

    const vals=[];
    const labels=["LUN","MAR","MIÉ","JUE","VIE","SÁB","DOM"];
    for(let i=0;i<7;i++){
      const d=new Date(weekStart); d.setDate(weekStart.getDate()+i);
      const key=keyOf(d);
      vals.push({key,label:labels[i],date:d,val:Number(records[key]||0),has:Object.prototype.hasOwnProperty.call(records,key)});
    }

    const total=vals.reduce((s,x)=>s+x.val,0);
    const gross=total*rate;

    // v1.31: compare current week with the previous Monday-Sunday week.
    const prevStart=new Date(weekStart); prevStart.setDate(prevStart.getDate()-7);
    const prevEnd=new Date(weekStart); prevEnd.setDate(prevEnd.getDate()-1);
    const previousTotal=Object.entries(records).reduce((sum,[key,value])=>{
      const d=parseKey(key); return d&&d>=prevStart&&d<=prevEnd ? sum+Number(value||0) : sum;
    },0);
    const delta=previousTotal>0?((total-previousTotal)/previousTotal*100):null;

    $v27("dashboardV27Packages").textContent=String(total);
    $v27("dashboardV27Gross").textContent=typeof money==="function"
      ?money(gross)
      :new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN"}).format(gross);
    const deltaEl=$v27("dashboardV31WeekDelta");
    if(deltaEl){
      deltaEl.className=delta===null?"":(delta>=0?"positive":"negative");
      deltaEl.textContent=delta===null?"Primera semana comparable":`${delta>=0?"↑":"↓"} ${Math.abs(delta).toFixed(0)}% vs. semana pasada`;
    }
    const netEl=$v27("dashboardV31WeekNet");
    if(netEl)netEl.textContent=previousTotal?`${previousTotal} paquetes la semana pasada`:"Sin semana anterior";
    $v27("dashboardV27Range").textContent=
      `Lunes ${weekStart.getDate()} → Domingo ${weekEnd.getDate()} de ${weekEnd.toLocaleDateString("es-MX",{month:"long",year:"numeric"})}`;

    const max=Math.max(1,...vals.map(x=>x.val));
    $v27("dashboardV27Chart").innerHTML=vals.map(x=>`
      <button type="button" class="dashboardV27Day ${x.has?"":"empty"}" data-day="${x.key}">
        <div class="dashboardV27BarWrap"><i style="height:${Math.max(5,(x.val/max)*100)}%"></i></div>
        <b>${x.val}</b><span>${x.label}</span>
      </button>`).join("");

    $v27("dashboardV27Chart").querySelectorAll("[data-day]").forEach(btn=>{
      btn.addEventListener("click",()=>{
        const d=btn.dataset.day;
        close();
        if(typeof window.openDayActions==="function") window.openDayActions(d);
      });
    });

    const worked=vals.filter(x=>x.has);
    const avg=worked.length?Math.round(total/worked.length):0;
    const best=vals.reduce((p,x)=>x.val>p.val?x:p,vals[0]);
    $v27("dashboardV27Average").textContent=String(avg);
    $v27("dashboardV27Best").textContent=best.val?String(best.val):"—";
    $v27("dashboardV27BestSub").textContent=best.val
      ?best.date.toLocaleDateString("es-MX",{weekday:"long",day:"numeric",month:"long"})
      :"Sin registros";

    const goal=Math.max(1,Number(localStorage.getItem(GOAL_KEY)||400));
    const pct=total/goal*100;
    const remaining=Math.max(0,goal-total);
    $v27("dashboardV27GoalLabel").textContent=`${goal} paquetes`;
    $v27("dashboardV27GoalCurrent").textContent=`${total} / ${goal}`;
    $v27("dashboardV27GoalPct").textContent=`${pct.toFixed(1).replace(".0","")}%`;
    $v27("dashboardV27GoalFill").style.width=Math.min(100,pct)+"%";
    $v27("dashboardV27GoalMsg").textContent=
      remaining?`Te faltan ${remaining} paquetes para alcanzar tu meta.`:"🔥 ¡Meta semanal alcanzada!";

    // v1.31: all-time performance from the same persistent records.
    const allEntries=Object.entries(records).filter(([k,v])=>parseKey(k)&&Number(v)>0);
    const allPackages=allEntries.reduce((sum,[,v])=>sum+Number(v||0),0);
    let allMoney=0;
    const weeklyTotals={};
    allEntries.forEach(([key,value])=>{
      const d=parseKey(key), qty=Number(value)||0;
      let dayRate=Number(db.rate);
      if(!Number.isFinite(dayRate)) dayRate=0;
      let latestRateDate="";
      for(const r of rateHistory){
        const rd=String(r&&r.date||"");
        const rr=Number(r&&r.rate);
        if(rd<=key && rd>=latestRateDate && Number.isFinite(rr)){
          latestRateDate=rd;
          dayRate=rr;
        }
      }
      allMoney+=qty*dayRate;
      const ws=new Date(d); ws.setHours(0,0,0,0); ws.setDate(ws.getDate()-((ws.getDay()+6)%7));
      const wk=keyOf(ws); weeklyTotals[wk]=(weeklyTotals[wk]||0)+qty;
    });
    let bestWeekKey="",bestWeekTotal=0;
    Object.entries(weeklyTotals).forEach(([wk,q])=>{if(q>bestWeekTotal){bestWeekTotal=q;bestWeekKey=wk;}});
    const fmtWeek=wk=>{const d=parseKey(wk);if(!d)return "—";const e=new Date(d);e.setDate(e.getDate()+6);return `${d.getDate()}–${e.getDate()} ${e.toLocaleDateString("es-MX",{month:"short"})}`;};
    $v27("dashboardV31AllPackages").textContent=String(allPackages);
    // Dashboard controller is isolated from the main app IIFE, so read
    // services from their persisted store instead of referencing its private
    // `services` variable (which caused a ReferenceError and stopped all
    // subsequent dashboard metrics from rendering).
    let dashboardServices=[];
    try{
      const storedServices=JSON.parse(localStorage.getItem("corte_paquetes_services_v1")||"[]");
      if(Array.isArray(storedServices)) dashboardServices=storedServices;
    }catch(e){}
    allMoney+=dashboardServices.reduce((sum,x)=>sum+Number(x&&x.amount||0),0);
    $v27("dashboardV31AllMoney").textContent=typeof money==="function"?money(allMoney):`$${allMoney.toFixed(2)}`;
    $v27("dashboardV31BestWeek").textContent=bestWeekTotal?`${bestWeekTotal} paquetes`:"—";
    $v27("dashboardV31BestWeekSub").textContent=bestWeekTotal?`Semana ${fmtWeek(bestWeekKey)}`:"Aún no hay suficientes datos";

    const pulseTitle=$v27("dashboardV31PulseTitle"), pulseText=$v27("dashboardV31PulseText");
    if(pulseTitle&&pulseText){
      if(!total){pulseTitle.textContent="Aún no arrancamos";pulseText.textContent="Registra paquetes y verás aquí tu ritmo semanal.";}
      else if(delta===null){pulseTitle.textContent="🔥 Buen comienzo";pulseText.textContent=`Llevas ${total} paquetes registrados esta semana.`;}
      else if(delta>=15){pulseTitle.textContent="🚀 Semana fuerte";pulseText.textContent=`Vas ${Math.round(delta)}% arriba de la semana pasada.`;}
      else if(delta>0){pulseTitle.textContent="📈 Vas mejorando";pulseText.textContent=`Llevas ${Math.round(delta)}% más paquetes que la semana pasada.`;}
      else if(delta<=-15){pulseTitle.textContent="⚠️ Bajó el ritmo";pulseText.textContent=`Vas ${Math.abs(Math.round(delta))}% abajo de la semana pasada.`;}
      else{pulseTitle.textContent="⚡ Ritmo estable";pulseText.textContent=`Tu ritmo está muy cerca del de la semana pasada.`;}
    }

    // v1.32 Modo Pro: projection, streak, intelligent target and achievements.
    const todayIndex=(now.getDay()+6)%7;
    const todayHas=Object.prototype.hasOwnProperty.call(records,todayKey);
    const futureSlots=Math.max(0,7-todayIndex-(todayHas?1:0));
    const projected=Math.round(total + avg*futureSlots);
    const projectionEl=$v27("dashboardV32Projection"), projectionText=$v27("dashboardV32ProjectionText");
    if(projectionEl&&projectionText){
      projectionEl.textContent=total?`${projected} paquetes`:"—";
      if(!total) projectionText.textContent="Registra paquetes para calcular tu ritmo.";
      else if(projected>=goal) projectionText.textContent=`A este ritmo superarías tu meta de ${goal}.`;
      else projectionText.textContent=`A este ritmo cerrarías cerca de ${projected}.`;
    }

    // Consecutive active-day streak. If today has no record, count back from yesterday.
    let streak=0;
    let cursor=new Date(now); cursor.setHours(0,0,0,0);
    if(!todayHas) cursor.setDate(cursor.getDate()-1);
    while(true){
      const k=keyOf(cursor);
      if(Number(records[k]||0)>0){streak++;cursor.setDate(cursor.getDate()-1);}else break;
    }
    const streakEl=$v27("dashboardV32Streak"), streakText=$v27("dashboardV32StreakText");
    if(streakEl&&streakText){
      streakEl.textContent=`${streak} ${streak===1?"día":"días"}`;
      streakText.textContent=streak>=7?"🔥 Una semana completa de actividad.":streak?"Sigue mañana para aumentar tu racha.":"Registra hoy y empieza tu racha.";
    }

    const remainingGoal=Math.max(0,goal-total);
    const neededDays=Math.max(1,futureSlots);
    const neededPerDay=remainingGoal?Math.ceil(remainingGoal/neededDays):0;
    const needEl=$v27("dashboardV32Need"), needLabel=$v27("dashboardV32NeedLabel"), needFill=$v27("dashboardV32NeedFill"), advice=$v27("dashboardV32Advice");
    if(needEl&&needLabel&&needFill&&advice){
      needEl.textContent=remainingGoal?`${neededPerDay}/día`:"META LISTA";
      needLabel.textContent=remainingGoal?`${remainingGoal} paquetes restantes`:`${total} paquetes · ${goal} objetivo`;
      needFill.style.width=Math.min(100,total/goal*100)+"%";
      if(!total) advice.textContent=`Tu meta es ${goal} paquetes. Registra el primer día para activar el análisis.`;
      else if(!remainingGoal) advice.textContent="🔥 Ya alcanzaste tu meta. Todo lo que sumes ahora es récord.";
      else if(neededPerDay<=avg) advice.textContent=`Vas a buen ritmo: necesitas ${neededPerDay} al día y promedias ${avg}.`;
      else advice.textContent=`Necesitas ${neededPerDay} al día. Tu promedio actual es ${avg}; puedes ajustar tu meta si hace falta.`;
    }

    const bestDayAll=allEntries.reduce((p,[k,v])=>Number(v)>p.val?{key:k,val:Number(v)}:p,{key:"",val:0});
    const badges=[];
    const addBadge=(icon,title,desc,ok)=>{badges.push({icon,title,desc,ok});};
    addBadge("🥉","Primeros 100","Supera 100 paquetes históricos",allPackages>=100);
    addBadge("🥈","500 paquetes","Llega a 500 paquetes acumulados",allPackages>=500);
    addBadge("🥇","1,000 paquetes","Llega a 1,000 paquetes acumulados",allPackages>=1000);
    addBadge("⚡","Día de 100+","Registra 100 o más en un día",bestDayAll.val>=100);
    addBadge("🔥","Semana 300+","Supera 300 paquetes en una semana",bestWeekTotal>=300);
    addBadge("👑","Récord semanal","Supera 600 paquetes en una semana",bestWeekTotal>=600);
    const unlocked=badges.filter(b=>b.ok).length;
    const badgeCount=$v27("dashboardV32AchievementCount"), badgeBox=$v27("dashboardV32Badges");
    if(badgeCount) badgeCount.textContent=`${unlocked}/${badges.length}`;
    if(badgeBox) badgeBox.innerHTML=badges.map(b=>`<div class="dashboardV32Badge ${b.ok?"unlocked":"locked"}"><b>${b.icon}</b><div><strong>${b.title}</strong><span>${b.desc}</span></div><i>${b.ok?"✓":"🔒"}</i></div>`).join("");
  }

  window.openDashboard=()=>open();

  document.addEventListener("DOMContentLoaded",()=>{
    const btn=$v27("dashboardBtn"), closeBtn=$v27("dashboardV27Close"), modal=$v27("dashboardModalV27"), goal=$v27("dashboardV27GoalEdit");
    if(btn)btn.addEventListener("click",open);
    if(closeBtn)closeBtn.addEventListener("click",close);
    const weeklyDashboardBtn=$v27("openDashboardFromHistory"); if(weeklyDashboardBtn)weeklyDashboardBtn.addEventListener("click",()=>{closeCutHistory();open();});
    if(modal)modal.addEventListener("click",e=>{if(e.target===modal)close()});
    if(goal)goal.addEventListener("click",()=>{
      const val=prompt("¿Cuántos paquetes quieres como meta semanal?",getGoal());
      if(val===null)return;
      const n=Math.floor(Number(val));
      if(!Number.isFinite(n)||n<1){alert("Escribe una meta válida.");return}
      localStorage.setItem(GOAL_KEY,String(n)); render();
    });
  });
})();


/* ===== v1.28 Dynamic Accent ===== */
(function(){
  function bindAccent(){
    const mode=$("accentMode"), color=$("accentColor");
    if(mode)mode.addEventListener("change",()=>{
      state.settings.accentMode=mode.value;
      if(mode.value==="preset" && !state.settings.accent)state.settings.accent="#72F4FF";
      if(typeof safeWrite==="function")safeWrite(); applyAccentSettings();
    });
    document.querySelectorAll(".accentDot").forEach(btn=>{
      btn.addEventListener("click",()=>{
        state.settings.accent=btn.dataset.accent;
        state.settings.accentMode="preset";
        if(typeof safeWrite==="function")safeWrite(); applyAccentSettings();
      });
    });
    if(color)color.addEventListener("input",()=>{
      state.settings.accent=color.value;
      state.settings.accentMode="custom";
      if(typeof safeWrite==="function")safeWrite(); applyAccentSettings();
    });
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",bindAccent);
  else bindAccent();
})();

(function(){const f=()=>{try{applyAccentSettings()}catch(e){}};if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",f);else f()})();

/* v1.28.2 — wallpaper/accent synchronization */
window.refreshDynamicAccent=function(){
  try{ return applyAccentSettings(); }catch(e){ return null; }
};

window.addEventListener("load",()=>{try{applyAccentSettings()}catch(e){}});

(function(){
  const restore=()=>{
    try{readAccentPrefs(); applyAccentSettings();}catch(e){}
  };
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",restore);
  window.addEventListener("load",restore);
})();
