/* ГЛАВНАЯ ДЕТАЛЬ — 30.000 s Canvas2D film, 1920x1080, 30 fps (900 frames).
   Revision: Opus 5.6 high-effort visual deltas (round-1/harvest/93-opus-high/visual-deltas.md, sections A–K).
   Deterministic: every value is a pure function of t; seeded arrays are built once on load.
   TALK is read from window.__TALK when injected before load (voice table hook; 7 rows, L07 speaker 'all'). */
(function () {
'use strict';

// ───────────────────────────── 1. DESIGN TABLES ─────────────────────────────
const FILM={W:1920,H:1080,FPS:30,DUR:30.0,FRAMES:900,CX:960,CY:540,FLOOR_Y:890};
const PAL={
  night:'#12303A',skyTop:'#0D2530',skyMid:'#12303A',skyLow:'#1A3F4A',moon:'#DCE3D2',moonShade:'#C4CFC0',
  wall:'#1E4650',wallWarm:'#2C5A55',dado:'#193C46',dadoWarm:'#254F4C',skirt:'#2E565C',skirtWarm:'#3D6C63',
  slab:'#0E2830',slabEdge:'#173A44',ceilLip:'#285660',mullion:'#1A3E48',mullionShade:'#122D36',
  floor:'#8A5A3C',floorWarm:'#9D6B46',floorShade:'#6E4530',floorShadeWarm:'#7D5137',
  trim:'#D9CDB2',trimWarm:'#E8D9B8',trimShade:'#A99F88',wood:'#B9794A',woodShade:'#8F5836',
  spruce:'#1F5B4A',spruceWarm:'#256B52',spruceLight:'#2F7A60',spruceDark:'#174638',trunk:'#7A4B33',trunkShade:'#5C3626',
  cream:'#F6E9D2',creamBright:'#FFF3DA',mandarin:'#F08A32',mandarinShade:'#CC6A20',
  burgundy:'#9E2F3C',burgundyShade:'#7A2230',mustard:'#E0A93B',mustardShade:'#B87E22',mustardLight:'#F0BE55',
  green:'#5E9B5A',greenShade:'#447942',blue:'#6FA0C4',blueShade:'#527F9F',
  gold:'#FFD06A',goldDeep:'#E09D2B',goldShade:'#C9821E',goldHi:'#FFF0B3',
  metal:'#A9B7B5',metalShade:'#7B8C8C',steelDark:'#2A464E',steelMid:'#3B5C65',tire:'#162C33',tireRim:'#C7B89B',
  kraft:'#CFA372',kraftShade:'#A87D4E',amber:'#FFA834',ink:'#12303A',cheek:'#D9705A',tongue:'#C86A5B'};
const STROKE={arm:24,leg:28,brow:4.8,mouth:4.2,glasses:3.6,string:2.2,clockHand:4.5};
const FONT={sans:'"PT Sans Narrow"',mono:'"PT Mono"',sansW:700,monoW:400};
// B. one centred text axis (x=960); sizes / maxW per the delta table
const TYPE={
  eyebrow:{f:'sans',s:36,min:30,tr:0.6,maxW:760},
  title:{f:'sans',s:120,min:96,tr:0,maxW:860},
  caption:{f:'sans',s:56,min:46,tr:0,maxW:860},
  gTop:{f:'sans',s:60,min:48,tr:0,maxW:720},
  gYear:{f:'sans',s:236,min:216,tr:0,maxW:600},
  gComp:{f:'sans',s:44,min:38,tr:0.2,maxW:640},
  gKick:{f:'sans',s:58,min:46,tr:0,maxW:720},
  stBox:{f:'mono',s:20,min:18,tr:0.4,maxW:104},
  stName:{f:'sans',s:26,min:22,tr:0.2,maxW:232}};
const SEED={snow:20271,roofs:20272,grain:20273,motes:20274,orn:20275,bulbs:20276};
const TEXT={
  eyebrow:'Трактородеталь Групп', title:'Главная деталь',
  c1:'Почти дотянулся!', c2:'Ещё чуть-чуть. Метра полтора.', c3:'Саша, нужна спецтехника!', c4:'Вот и дотянулись!',
  gTop:'С наступающим Новым годом', gYear:'2027', gComp:'Трактородеталь Групп', gKick:'Главная деталь — это вы.',
  stBox:['ЗВЕЗДА','1 ШТ.'], stLoader:'Трактородеталь Групп'};
const TEXT_POS={
  cx:960, eyebrow:[960,140], title:[960,262], caption:[960,250],
  gTop:[960,148], gYear:[960,346], gComp:[960,408], gKick:[960,480],
  scrim:{cx:960,cy:290,rx:480,ry:260,a:0.34,c:'#12303A'},
  shadow:'rgba(6,20,26,0.44)', shadowDy:4};
const GRAIN={seed:20273,w:1920,h:1080,a:0.045,step:2};

const OUT={
  win:[80,80,1500,520],
  sky:[{y:80,h:180,c:'#0D2530'},{y:260,h:170,c:'#12303A'},{y:430,h:170,c:'#1A3F4A'}],
  moon:{x:230,y:190,r:36,c:'#DCE3D2',shade:{dx:11,dy:-5,r:32,c:'#C4CFC0'},halo:{r:84,a:0.09}},
  roofs:[[70,155,540,'gable',2],[215,140,554,'flat',1],[345,175,528,'gable',3],[510,130,550,'flat',1],
    [630,180,536,'gable',2],[800,150,556,'flat',2],[940,165,532,'gable',2],[1095,145,548,'flat',1],
    [1230,185,538,'gable',2],[1405,190,546,'flat',1]],
  roofBack:'#17363F',roofFront:'#0C222B',roofSnow:'#6F8C92',lit:{c:'#D9A24A',w:10,h:14,a:0.74}};
const SNOW=[
  {n:72,r:[1.4,2.3],v:38,sway:8,f:0.13,a:0.42},
  {n:46,r:[2.5,3.7],v:66,sway:14,f:0.17,a:0.64},
  {n:22,r:[3.9,5.3],v:104,sway:20,f:0.21,a:0.80}];
const ROOM={
  ceil:{y:0,h:46,lipY:46,lipH:10},wall:{y:56,h:834},dado:{y:760,h:130},skirt:{y:876,h:14},
  floor:{y:890,h:28,jointsX:[160,390,630,880,1130,1380,1620,1820],jointW:3},
  bayStripe:{x0:32,x1:1280,y:899,h:5,dash:64,gap:26,c:'#E0A93B',a:0.30},
  slab:{y:918,h:162,edgeH:6},joists:{y:986,h:22,w:120,step:240,x0:60},
  bayJamb:{x:0,y:56,w:18,h:834,c:'#163741',shade:'#0E2830'},
  winFrame:{x:80,y:80,w:1500,h:520,frameW:14,r:8,sillOver:14,sillH:14,glassTint:'rgba(120,175,185,0.05)',
    mullionsX:[580,1080],transomY:476,barW:10}};
const CLOCK={cx:1790,cy:175,r:52,rimW:7,minStart:55,minEnd:58,t0:2.0,t1:22.0};
const WALL_GARLAND={pts:[[1580,96],[1745,146],[1912,88]],bulbsU:[0.14,0.30,0.46,0.62,0.78,0.92]};
const TREE={
  cx:1520,tipY:205,floorY:890,pinH:18,
  stand:{w:124,h:38,collarW:56,collarH:14},trunk:{y0:792,y1:854,hw0:21,hw1:27},
  tiers:[
    {yBase:825,yTop:635,hw:235,lobes:7},{yBase:705,yTop:515,hw:195,lobes:6},
    {yBase:580,yTop:400,hw:154,lobes:5},{yBase:460,yTop:295,hw:110,lobes:4},
    {yBase:350,yTop:205,hw:66,lobes:3}]};
const ORN=[
  [0,-0.62,0.72,'ball',15,'#9E2F3C','#7A2230'],[0,-0.32,0.52,'gear',17,'#E0A93B','#B87E22'],
  [0,0.02,0.78,'ball',14,'#F6E9D2','#CDBD9E'],[0,0.34,0.58,'bearing',16,'#A9B7B5','#7B8C8C'],
  [0,0.62,0.74,'ball',15,'#F08A32','#CC6A20'],[1,-0.56,0.68,'ball',14,'#E0A93B','#B87E22'],
  [1,-0.18,0.48,'tractor',18,'#9E2F3C','#7A2230'],[1,0.20,0.70,'ball',15,'#F08A32','#CC6A20'],
  [1,0.54,0.60,'ball',14,'#F6E9D2','#CDBD9E'],[2,-0.50,0.66,'nut',14,'#A9B7B5','#7B8C8C'],
  [2,-0.08,0.54,'ball',14,'#9E2F3C','#7A2230'],[2,0.44,0.68,'ball',13,'#E0A93B','#B87E22'],
  [3,-0.42,0.64,'ball',13,'#F08A32','#CC6A20'],[3,0.10,0.50,'gear',14,'#E0A93B','#B87E22'],
  [3,0.42,0.70,'ball',12,'#F6E9D2','#CDBD9E'],[4,-0.16,0.68,'ball',11,'#9E2F3C','#7A2230']];
const BULBS={r:5.5,glowR:24,off:'#9FA28D',on:['#FFE3A0','#FFC45E','#FFEFCB'],
  rows:[[-48,320,50,324,10,4],[-86,426,88,430,14,5],[-124,544,126,548,18,7],[-162,668,164,672,22,8],[-200,790,202,794,25,8]]};
const MOTES={n:24,x0:1220,x1:1830,y0:145,y1:835,r:[2.0,4.2],v:[10,22],a:[0.18,0.42],tOn:18.20};
const WARM_VEIL={cx:1520,cy:205,r:1320,c0:'rgba(255,208,106,0.21)',c1:'rgba(240,138,50,0.07)',rimC:'rgba(255,214,130,0.11)'};

const RIG={hipY:-128,hipHalf:17,ankleX:20,ankleY:-14,thigh:58,shin:58,shY:-242,shHalf:44,uArm:60,fArm:56,handR:12.5,neckY:-258,headCY:-48,headRx:41,headRy:45};
const FACE={eyeX:16,eyeY:-2,eyeRx:4.6,eyeRy:6.9,gazePx:[4.2,3.2],browY:-18,browL:16,nose:[0,7,4.8],mouthY:21,cheek:[26,12,7.5,0.22],ear:[41,3,7.5,10.5]};
const EXPR={
  neutral:{eye:1.0,by:0,br:0,mw:10,mc:3,mo:0}, focus:{eye:0.84,by:2,br:5,mw:9,mc:2,mo:0},
  strain:{eye:0.78,by:-4,br:-4,mw:8,mc:-1,mo:3}, sheepish:{eye:0.88,by:-5,br:-7,mw:12,mc:5,mo:0},
  deadpan:{eye:0.82,by:-1,br:2,mw:10,mc:1,mo:0,oneBrow:-7}, grin:{eye:0.88,by:-3,br:-4,mw:15,mc:8,mo:0},
  awe:{eye:1.18,by:-7,br:-3,mw:7,mc:0,mo:6}, wait:{eye:1.06,by:-5,br:-2,mw:8,mc:1,mo:0},
  smile:{eye:0.90,by:-4,br:-4,mw:15,mc:9,mo:0}, delighted:{eye:1.04,by:-8,br:-6,mw:16,mc:10,mo:8},
  glad:{eye:0.62,by:-6,br:-4,mw:17,mc:11,mo:6}};
const CAST={
  zhenya:{name:'Женя',role:'sales',k:1.01,skin:'#ECC09B',hair:'#4B3429',top:'#6FA0C4',top2:'#527F9F',acc:'#F6E9D2',legs:'#29404C',shoe:'#4B3027',side:1},
  olya:{name:'Оля',role:'office',k:0.97,skin:'#F1C7A4',hair:'#78422B',top:'#9E2F3C',top2:'#7A2230',acc:'#F6E9D2',legs:'#2B4452',shoe:'#F6E9D2',side:1},
  dasha:{name:'Даша',role:'warehouse',k:0.96,skin:'#EBB992',hair:'#523526',top:'#5E9B5A',top2:'#447942',acc:'#F08A32',under:'#F6E9D2',legs:'#2E4650',shoe:'#7A4B33',side:1},
  igor:{name:'Игорь',role:'service',k:1.03,skin:'#DDA47D',hair:'#382A26',top:'#B9794A',top2:'#8F5836',acc:'#F08A32',legs:'#353B45',shoe:'#2D2826',side:1},
  sasha:{name:'Саша',role:'delivery',k:0.92,skin:'#E8B58F',hair:'#42322B',top:'#26444E',top2:'#1A323A',acc:'#9E2F3C',acc2:'#F6E9D2',side:1}};
const BLINK={dur:0.13,times:{
  zhenya:[1.95,4.65,7.40,10.80,14.10,16.70,19.10,22.40,26.10,28.90],
  olya:[1.15,3.85,6.85,9.60,13.45,15.95,18.45,21.80,25.40,28.40],
  dasha:[1.60,4.20,7.10,10.20,13.85,16.40,18.90,22.90,26.80,29.10],
  igor:[0.85,3.40,6.30,9.10,12.90,15.50,18.15,21.20,24.80,27.95],
  sasha:[11.40,14.40,17.30,20.60,23.90,27.40]}};
const IDLE={phase:{zhenya:0.2,olya:1.4,dasha:2.6,igor:3.8,sasha:5.0},breathAmp:2.6,breathHz:0.28};

// C. blocking (nobody crosses): load order is Даша, Игорь, Оля, Женя back-to-front
const MOVE_X={
  dasha:[[0,9.20,690,690],[9.20,10.30,690,880]],
  igor:[[0,9.30,835,835],[9.30,10.35,835,1000]],
  olya:[[0,3.90,985,985],[3.90,4.30,985,1010],[9.40,10.40,1010,1110]],
  zhenya:[[0,0.50,1195,1195],[0.50,1.25,1195,1235],[4.30,5.05,1235,1180],[9.40,10.40,1180,1225]]};

// I. poses (rev): ranges 2.45–11.20 / 2.60–11.20 / 5.20–11.40 / 9.50–12.75 replaced; rows from 19.60 (zhenya) / 20.40 (others) deleted; no wave/clink overlays
const POSES={
  zhenya:[
    {t:0,d:0,lean:10,head:-22,cr:0,L:[-38,-146],R:[68,-282],x:'focus',g:[1,-0.9]},
    {t:0.50,d:0.45,lean:8,head:-20,cr:6,L:[-44,-154],R:[54,-256],x:'focus',g:[1,-0.8]},
    {t:1.25,d:0.40,lean:14,head:-30,cr:-8,L:[-48,-178],R:[88,-356],x:'strain',g:[1,-1.0]},
    {t:2.45,d:0.35,lean:10,head:-6,L:[-48,-170],R:[84,-350],x:'grin',g:[-1,0]},
    {t:4.30,d:0.45,lean:-2,head:4,L:[-50,-160],R:[58,-180],x:'sheepish',g:[-0.8,0.1]},
    {t:5.20,d:0.40,lean:12,head:12,cr:16,L:[-24,-120],R:[52,-112],x:'smile',g:[0.6,0.7]},
    {t:5.85,d:0.35,lean:-3,head:0,cr:0,L:[-48,-142],R:[48,-142],x:'smile',g:[-0.8,0]},
    {t:8.70,d:0.35,lean:-8,head:-4,x:'wait',g:[-1,-0.2]},
    {t:10.90,d:0.35,lean:-6,x:'smile',g:[-1,0]},
    {t:13.35,d:0.45,lean:-4,head:-18,x:'awe',g:[-0.8,-0.8]},
    {t:15.10,d:0.50,lean:2,head:-30,x:'awe',g:[0.1,-1.0]},
    {t:16.90,d:0.30,lean:6,head:-32,R:[70,-300],x:'wait',g:[0.6,-1.0]},
    {t:17.60,d:0.30,R:[66,-262]},
    {t:17.95,d:0.35,lean:4,head:-12,L:[-68,-262],R:[74,-280],x:'delighted',g:[0.5,-0.5]},
    {t:19.80,d:0.40,lean:0,head:-2,L:[-52,-142],R:[56,-110],x:'glad',g:[0,0]},
    {t:20.20,d:0.50,R:[58,-208]},
    {t:27.15,d:0.30,R:[66,-300],x:'delighted'}],
  olya:[
    {t:0,d:0,lean:5,head:-20,cr:0,L:[-24,-186],R:[24,-180],x:'focus',g:[1,-0.8]},
    {t:2.60,d:0.35,lean:3,head:-6,x:'smile',g:[1,-0.3]},
    {t:3.55,d:0.30,lean:4,head:-14,R:[70,-262],x:'deadpan',g:[1,-0.7]},
    {t:4.10,d:0.15,lean:8,L:[-18,-192],R:[14,-192]},
    {t:4.40,d:0.25,R:[30,-200],x:'deadpan',g:[0.7,-0.1]},
    {t:6.20,d:0.35,lean:-3,head:0,L:[-24,-186],R:[36,-156],x:'smile',g:[-1,0]},
    {t:8.70,d:0.35,lean:-8,head:-2,x:'wait',g:[-1,-0.1]},
    {t:10.90,d:0.35,lean:-5,x:'smile',g:[-1,0.1]},
    {t:13.30,d:0.45,lean:-3,head:-20,x:'awe',g:[-0.6,-0.9]},
    {t:15.10,d:0.50,lean:3,head:-30,x:'awe',g:[0.3,-1.0]},
    {t:16.90,d:0.30,lean:6,head:-30,x:'wait',g:[0.8,-1.0]},
    {t:17.95,d:0.35,lean:2,head:-8,L:[-22,-206],R:[22,-206],x:'delighted',g:[0.4,-0.3]},
    {t:18.60,d:0.25,L:[-12,-204],R:[12,-204],x:'glad'},{t:18.90,d:0.22,L:[-34,-208],R:[34,-208]},{t:19.16,d:0.22,L:[-12,-204],R:[12,-204]},
    {t:19.80,d:0.40,lean:0,head:-2,L:[-24,-112],R:[32,-150],x:'glad',g:[0,0]},
    {t:20.20,d:0.50,L:[-54,-206],R:[46,-144]},
    {t:27.15,d:0.30,L:[-62,-296],x:'delighted'}],
  dasha:[
    {t:0,d:0,lean:4,head:-18,cr:0,L:[-28,-172],R:[34,-172],x:'smile',g:[1,-0.7]},
    {t:5.20,d:0.30,lean:5,head:-4,x:'neutral',g:[1,-0.1]},
    {t:7.70,d:0.40,lean:4,head:-2,L:[-26,-176],R:[28,-222],x:'smile',g:[0.8,-0.2]},
    {t:8.70,d:0.35,lean:-6,head:-2,L:[-28,-174],R:[32,-174],x:'wait',g:[-1,-0.1]},
    {t:10.60,d:0.35,lean:-6,head:0,x:'smile',g:[-1,0]},
    {t:12.15,d:0.45,lean:-12,head:8,cr:4,L:['w',792,700],R:[30,-168],x:'focus',g:[-1,0.1]},
    {t:12.75,d:0.45,lean:-6,head:10,cr:16,L:[-60,-84],R:[-20,-84],x:'smile',g:[-0.4,0.7]},
    {t:13.25,d:0.45,lean:-4,head:-22,cr:0,L:[-52,-148],R:[52,-148],x:'awe',g:[-0.4,-0.9]},
    {t:15.10,d:0.50,lean:4,head:-30,x:'awe',g:[0.5,-1.0]},
    {t:16.90,d:0.30,lean:7,head:-28,x:'wait',g:[0.9,-0.9]},
    {t:17.95,d:0.35,lean:0,head:-8,L:[-58,-290],R:[66,-290],x:'delighted',g:[0.3,-0.4]},
    {t:19.80,d:0.40,head:-2,L:[-40,-130],R:[30,-110],x:'glad',g:[0,0]},
    {t:20.20,d:0.50,L:[-48,-144],R:[40,-200]},
    {t:27.15,d:0.30,R:['w',926,592],x:'delighted'}],
  igor:[
    {t:0,d:0,lean:4,head:-16,cr:0,L:[-46,-142],R:[46,-142],x:'neutral',g:[1,-0.7]},
    {t:2.60,d:0.35,lean:4,head:-4,x:'smile',g:[1,-0.2]},
    {t:6.10,d:0.35,lean:3,head:-2,R:[22,-228],x:'grin',g:[-0.8,0]},
    {t:8.70,d:0.30,lean:-6,R:[34,-184],x:'grin',g:[-1,0]},
    {t:9.00,d:0.30,R:[30,-152]},
    {t:10.40,d:0.35,lean:-4,L:[-50,-142],R:[46,-142],x:'smile',g:[-1,0.1]},
    {t:13.30,d:0.45,lean:-2,head:-20,x:'awe',g:[-0.5,-0.9]},
    {t:15.10,d:0.50,lean:4,head:-30,x:'awe',g:[0.4,-1.0]},
    {t:16.90,d:0.30,lean:6,head:-28,x:'wait',g:[0.8,-0.9]},
    {t:17.95,d:0.35,lean:2,head:-8,L:[-56,-156],R:[66,-266],x:'delighted',g:[0.5,-0.3]},
    {t:19.30,d:0.40,lean:0,head:0,L:[-48,-144],R:[30,-152],x:'grin',g:[0,0]},
    {t:19.80,d:0.40,head:-2,L:[-36,-112],R:[40,-142],x:'glad',g:[0,0]},
    {t:20.20,d:0.50,L:[-36,-200],R:[46,-142]},
    {t:27.15,d:0.30,L:['w',950,592],x:'delighted'}]};
// 7 rows from the voice log: L01 zhenya, L02 olya, L03 igor, L04 zhenya, L05 dasha, L06 dasha, L07 'all' (opens all five mouths, own phases)
const TALK_DEFAULT=[['zhenya',2.51,3.396],['olya',4.41,6.359],['igor',6.75,8.70],['zhenya',18.76,19.598],['dasha',20.852,23.997],['dasha',24.91,26.498],['all',27.31,28.271]];
const TALK=(typeof window!=='undefined'&&window.__TALK)?window.__TALK:TALK_DEFAULT;
const HEAD_DELAY={dasha:0.00,igor:0.06,olya:0.12,zhenya:0.18};

// D/E/F. loader (1.5× body, hook boom, FK Sasha in the cab)
const LOADER={
  xStart:-420,xPark:440,tIn0:9.00,tIn1:11.30,tShow:8.95,floorY:890,scale:1.5,
  wheels:[{dx:-115,dy:-60,r:60,rimR:27,hubR:10,lugs:6},{dx:105,dy:-60,r:60,rimR:27,hubR:10,lugs:6}],
  chassis:{x:-185,y:-150,w:355,h:74,r:16,c:'#E0A93B',shade:'#B87E22'},
  bumper:{x:-194,y:-126,w:24,h:50,r:8,c:'#2A464E',shade:'#162C33'},
  nose:{pts:[[85,-150],[172,-124],[172,-78],[85,-76]],c:'#E0A93B',shade:'#B87E22'},
  hood:{x:-180,y:-196,w:145,h:52,r:12,c:'#E0A93B',shade:'#B87E22',grille:[-172,-182,36,28]},
  cab:{x:-70,y:-335,w:165,h:186,r:18,c:'#E0A93B',shade:'#B87E22',roofLip:[-76,-341,177,12],
    winBg:'#1C3E48',winWarm:'#3E665C',glassGlare:'rgba(246,233,210,0.12)'},
  win:{dx0:-87,dx1:126,y0:408,y1:600,r:16},
  beacon:{dx:12,dy:-350,baseW:22,baseH:8,domeR:11,hz:1.08,glowR:58},
  pivot:{dx:-162,dy:584},
  boom:{stages:[{len:470,h:50,c:'#E0A93B',shade:'#B87E22'},{len:340,h:40,c:'#E6B349',shade:'#BD8426'},
    {len:340,h:31,c:'#ECC05B',shade:'#C58D2E'},{len:340,h:23,c:'#F0C86B',shade:'#C99234'}],collarW:14,collarC:'#2A464E',shadeFrac:0.28},
  cyl:{baseDx:-48,baseDy:-138,attach:207,barrelH:14,rodH:8,c:'#2A464E',rodC:'#A9B7B5'},
  hook:{discR:13,pinR:5,blockW:20,blockH:12,blockY:8,hookR:8,hookLW:5,drop:30},
  name:{dx:-62,y:689},                     // touch-up 2: smaller (26 px) and nudged 5 px up → clear gap to both fender arcs
  logo:{dx:-154,y:630,size:48},            // touch-up 2: green TD gear only (transparent bg, cropped), on the rear engine cover between grille and cab
  fender:{r:98,w:14,a0:200,a1:340},
  step:{dx0:-50,dx1:36,y1:796,y2:832,h:9},
  light:{dx:236,y:742,rx:12,ry:15,glowR:150,poolDx:400,poolY:892,poolRx:170,poolRy:16},
  clump:{dx:150,y0:372,y1:668,t0:11.34,dur:0.44}};

// touch-up 2: TD_logo.png = gear+tractor cropped to the gear circle (422×422 RGBA), white field keyed out to transparent (RGB neutralised), embedded as a data URI at the bottom of this file; decoded before __fontsReady
const LOGO={img:new Image(),ready:false};

const STOOL={w:78,h:72,step1Y:-36,treadH:10,legW:11,c:'#B9794A',shade:'#8F5836'};
const STAR_BOX={w:112,h:64,flapH:18,c:'#CFA372',shade:'#A87D4E',inner:'#8B633A',stencil:TEXT.stBox,lead:21,cx:2,cy:738};
const STAR={R:46,ri:20.6,pts:5,c:'#FFD06A',shade:'#E09D2B',hi:'#FFF0B3',glowR:140,hang:58};
const CLIPBOARD={w:32,h:44,r:4,c:'#C99662',shade:'#A37446',paper:'#F6E9D2',clip:'#A9B7B5',penC:'#12303A'};
const RADIO={w:22,h:42,r:5,antH:24,c:'#253D45',shade:'#16282E',ledOff:'#6B7D7B',ledOn:'#5E9B5A'};
const CRATES=[
  {x:1615,y:890,w:120,h:82,kind:'wood',c:'#B9794A',shade:'#8F5836',stencil:null},
  {x:1388,y:890,w:84,h:64,kind:'gift',c:'#9E2F3C',shade:'#7A2230',ribbon:'#FFD06A'},
  {x:1482,y:890,w:72,h:52,kind:'gift',c:'#F6E9D2',shade:'#D2C2A4',ribbon:'#9E2F3C'},
  {x:1564,y:890,w:62,h:44,kind:'gift',c:'#F08A32',shade:'#CC6A20',ribbon:'#F6E9D2'},
  {x:1318,y:890,w:76,h:56,kind:'tray',c:'#A97448',shade:'#835632'}];
const MUG={w:24,h:26,r:5,handleR:7,colors:{zhenya:'#F6E9D2',dasha:'#9E2F3C',igor:'#F6E9D2'},steamA:0.35};
const MANDARIN={r:15,c:'#F08A32',shade:'#CC6A20',leaf:'#5E9B5A'};

// J. events (seconds)
const EVENTS={
  frame0End:0.20, climb:[0.50,1.25], reach:[1.25,2.45], titleFade:[2.10,2.50],
  olyaStep:[3.90,4.30], penTap:4.25, stepDown:[4.30,5.05], stoolNudge:[5.20,5.85],
  radioPull:6.10, radioClick:6.55, glanceLeft:[8.70,9.00], radioPocket:[9.00,9.30],
  loaderIn:[9.00,11.30], loaderRock:11.30, snowClump:[11.34,11.78], sashaNod:[11.55,12.05],
  starHand:[12.15,12.70], dashaBack:[12.75,13.25], boomLift:[13.20,16.90], pauseTop:[16.90,17.15],
  microNudge:[17.15,17.45], holdBreath:[17.45,17.60], starSeat:[17.60,17.90], hookRelease:[17.90,18.10],
  bulbCascade:[17.95,18.80], warmBloom:[18.00,19.20], boomRetract:[18.10,19.25], sashaHat:[18.20,18.95],
  boomBow:[19.30,20.05], engineOff:[20.00,20.80], kickerIn:24.85, greetIn:[20.60,21.50], toast:[27.15,27.45], clink:27.45, endHold:30.00};
// B. caption timing: in = talk start, end = min(maxEnd, talk end + 0.45)
const CAPTION_MAP=[{key:'c1',talkIdx:0,maxEnd:4.25},{key:'c2',talkIdx:1,maxEnd:6.50},{key:'c3',talkIdx:2,maxEnd:8.90},{key:'c4',talkIdx:3,maxEnd:20.40}];

// ───────────────────────────── 2. MOTION FORMULAS ─────────────────────────────
const PI=Math.PI,PI2=PI*2;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const lerp=(a,b,u)=>a+(b-a)*u;
const S=(t,a,b)=>{const u=clamp((t-a)/(b-a));return u*u*(3-2*u);};
const Q=(t,a,b)=>{const u=clamp((t-a)/(b-a));return u*u*u*(10+u*(-15+6*u));};
const bez=(a,b,c,d,u)=>{const v=1-u;return v*v*v*a+3*v*v*u*b+3*v*u*u*c+u*u*u*d;};
const qbez=(a,b,c,u)=>{const v=1-u;return v*v*a+2*v*u*b+u*u*c;};
const rng=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let x=Math.imul(seed^seed>>>15,1|seed);x=x+Math.imul(x^x>>>7,61|x)^x;return((x^x>>>14)>>>0)/4294967296;};
const W=t=>S(t,18.00,19.20);
const R2=deg=>deg*Math.PI/180;
const mod=(a,n)=>((a%n)+n)%n;
// camera push-in: world layers only, 2.5 % about (960,890) from 20.20 to 29.70
const zoomAt=t=>1+0.025*S(t,20.20,29.70);

// ───────────────────────────── 3. COLOUR / PATH / TEXT HELPERS ─────────────────────────────
function hexRgb(h){const n=parseInt(h.slice(1),16);return[(n>>16)&255,(n>>8)&255,n&255];}
function lerpHex(c0,c1,u){if(u<=0)return c0;if(u>=1)return c1;const a=hexRgb(c0),b=hexRgb(c1);
  return`rgb(${Math.round(lerp(a[0],b[0],u))},${Math.round(lerp(a[1],b[1],u))},${Math.round(lerp(a[2],b[2],u))})`;}
function rgba(c,a){const[r,g,b]=hexRgb(c);return`rgba(${r},${g},${b},${a})`;}
function shadeC(c,amt){ return lerpHex(c,'#06161C',amt); }
function rrAdd(ctx,x,y,w,h,r){const q=Array.isArray(r)?r:[r,r,r,r];
  ctx.moveTo(x+q[0],y);ctx.lineTo(x+w-q[1],y);ctx.arcTo(x+w,y,x+w,y+q[1],q[1]);
  ctx.lineTo(x+w,y+h-q[2]);ctx.arcTo(x+w,y+h,x+w-q[2],y+h,q[2]);
  ctx.lineTo(x+q[3],y+h);ctx.arcTo(x,y+h,x,y+h-q[3],q[3]);
  ctx.lineTo(x,y+q[0]);ctx.arcTo(x,y,x+q[0],y,q[0]);ctx.closePath();}
function rr(ctx,x,y,w,h,r){ctx.beginPath();rrAdd(ctx,x,y,w,h,r);}
function circ(ctx,x,y,r){ctx.beginPath();ctx.arc(x,y,Math.max(0.01,r),0,PI2);}
function ell(ctx,x,y,rx,ry,rot=0){ctx.beginPath();ctx.ellipse(x,y,Math.max(0.01,rx),Math.max(0.01,ry),rot,0,PI2);}
function poly(ctx,pts){ctx.beginPath();for(let i=0;i<pts.length;i++){const p=pts[i];if(i===0)ctx.moveTo(p[0],p[1]);else ctx.lineTo(p[0],p[1]);}ctx.closePath();}
function seg(ctx,x0,y0,x1,y1){ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();}
function rotPt(x,y,deg,cx,cy){const c=Math.cos(R2(deg)),s=Math.sin(R2(deg)),dx=x-cx,dy=y-cy;return[cx+dx*c-dy*s,cy+dx*s+dy*c];}
function gradGlow(ctx,x,y,r,stops){const g=ctx.createRadialGradient(x,y,0,x,y,Math.max(0.1,r));for(const[o,c]of stops)g.addColorStop(o,c);return g;}

function fontStr(cls,size){const ty=TYPE[cls];return `${ty.f==='mono'?FONT.monoW:FONT.sansW} ${size}px ${ty.f==='mono'?FONT.mono:FONT.sans}`;}
function setFont(ctx,cls,size){const ty=TYPE[cls];ctx.font=fontStr(cls,size);ctx.letterSpacing=(ty.tr||0)+'px';}
function fitSize(ctx,str,cls,maxW){const ty=TYPE[cls];let s=ty.s;setFont(ctx,cls,s);
  let w=ctx.measureText(str).width;
  while(w>maxW&&s-1>=ty.min){s-=1;setFont(ctx,cls,s);w=ctx.measureText(str).width;}
  ctx.letterSpacing='0px';return s;}
function measure(ctx,str,cls,size){setFont(ctx,cls,size);const w=ctx.measureText(str).width;ctx.letterSpacing='0px';return w;}
// all screen text is centred on x=960 (textAlign center)
function drawText(ctx,str,x,y,cls,size,col,alpha=1,shadow=true){
  if(alpha<=0.001)return;
  ctx.save();
  ctx.globalAlpha*=alpha;
  setFont(ctx,cls,size);ctx.textAlign='center';ctx.textBaseline='alphabetic';
  if(shadow){ctx.fillStyle=TEXT_POS.shadow;ctx.fillText(str,x,y+TEXT_POS.shadowDy);}
  ctx.fillStyle=col;ctx.fillText(str,x,y);
  ctx.restore();
}
// loader flank name: filled PT Sans Narrow 700 34 px, ink, centred, auto-shrunk to maxW
function drawName(ctx,str,cx,base,cls,maxW,col,shadow=false){
  const ty=TYPE[cls];let s=ty.s;setFont(ctx,cls,s);let w=ctx.measureText(str).width;
  while(w>maxW&&s-1>=ty.min){s-=1;setFont(ctx,cls,s);w=ctx.measureText(str).width;}
  ctx.save();ctx.textAlign='center';ctx.textBaseline='alphabetic';
  if(shadow){ctx.fillStyle=TEXT_POS.shadow;ctx.fillText(str,cx,base+TEXT_POS.shadowDy);}
  ctx.fillStyle=col;ctx.fillText(str,cx,base);ctx.restore();ctx.letterSpacing='0px';
}
function drawStencil(ctx,str,x,y,cls,maxW,col,align='left'){
  // auto-shrink to maxW; if the min size is still wider, tighten tracking then squeeze horizontally
  const s=fitSize(ctx,str,cls,maxW);
  setFont(ctx,cls,s);
  let w=ctx.measureText(str).width;
  if(w>maxW){ctx.letterSpacing='0px';w=ctx.measureText(str).width;}
  ctx.save();ctx.translate(x,y);
  if(w>maxW)ctx.scale(maxW/w,1);
  ctx.textAlign=align;ctx.textBaseline='alphabetic';ctx.fillStyle=col;ctx.fillText(str,0,0);
  ctx.restore();ctx.letterSpacing='0px';ctx.textAlign='left';ctx.textBaseline='alphabetic';
}

// ───────────────────────────── 4. SEEDED ARRAYS (BUILT ONCE ON LOAD) ─────────────────────────────
const SNOW_P=SNOW.map((L,li)=>{const r=rng(SEED.snow+li*7),arr=[];
  for(let i=0;i<L.n;i++)arr.push({x:r()*1520,y:r()*540,k:0.85+0.3*r(),ph:r()*PI2,rr:r()});return arr;});
const MOTES_P=(()=>{const r=rng(SEED.motes),a=[];
  for(let i=0;i<MOTES.n;i++)a.push({x:lerp(MOTES.x0,MOTES.x1,r()),y:lerp(MOTES.y0,MOTES.y1,r()),r:lerp(MOTES.r[0],MOTES.r[1],r()),
    v:lerp(MOTES.v[0],MOTES.v[1],r()),a:lerp(MOTES.a[0],MOTES.a[1],r()),ph:r()*PI2,ph2:r()*PI2});return a;})();
const ORN_POS=ORN.map((o,idx)=>{const tier=TREE.tiers[o[0]];
  return {x:TREE.cx+o[1]*tier.hw*(0.28+0.72*o[2]),y:lerp(tier.yTop,tier.yBase,o[2]),tw:0.9+0.2*((idx*37)%11)/11};});
const GRAIN_CANVAS=(()=>{const w=GRAIN.w,h=GRAIN.h;const cv=document.createElement('canvas');cv.width=w;cv.height=h;const g=cv.getContext('2d');
  const r=rng(SEED.grain);
  for(let y=0;y<h;y+=GRAIN.step)for(let x=0;x<w;x+=GRAIN.step){
    if(r()<0.42)continue;
    const warm=r()<0.5, sz=r()<0.18?2*GRAIN.step:GRAIN.step;
    g.fillStyle=warm?'rgba(246,233,210,0.35)':'rgba(12,30,36,0.35)';
    g.fillRect(x,y,sz,sz);
  }
  return cv;})();

// ───────────────────────────── 5. OUTSIDE (clipped to window) ─────────────────────────────
function snowPos(p,L,t){
  return {x:80+mod(p.x+L.sway*Math.sin(PI2*L.f*t+p.ph),1520)-10,
    y:80+mod(p.y+L.v*p.k*t,540)-10};
}
function drawOutside(ctx,t){
  const [wx,wy,ww,wh]=OUT.win;
  ctx.save();
  rr(ctx,wx,wy,ww,wh,ROOM.winFrame.r);ctx.clip();
  for(const b of OUT.sky){ctx.fillStyle=b.c;ctx.fillRect(wx,b.y,ww,b.h);}
  // moon (moved to 230,190) + soft halo
  const m=OUT.moon;
  ctx.fillStyle=gradGlow(ctx,m.x,m.y,m.halo.r,[[0,rgba(m.c,m.halo.a)],[0.55,rgba(m.c,m.halo.a*0.35)],[1,rgba(m.c,0)]]);
  circ(ctx,m.x,m.y,m.halo.r);ctx.fill();
  ctx.fillStyle=m.c;circ(ctx,m.x,m.y,m.r);ctx.fill();
  ctx.save();circ(ctx,m.x,m.y,m.r);ctx.clip();ctx.fillStyle=m.shade.c;circ(ctx,m.x+m.shade.dx,m.y+m.shade.dy,m.shade.r);ctx.fill();ctx.restore();
  // snowy roofs + lit windows
  OUT.roofs.forEach((r,i)=>{
    const [x,w,top,kind,lit]=r;
    if(kind==='gable'){
      const eave=top+16,apex=top-8;
      ctx.fillStyle=OUT.roofBack;ctx.fillRect(x,eave-2,w,640-eave);
      if(i%3===0){ctx.fillStyle=OUT.roofBack;ctx.fillRect(x+w*0.68,top-11,15,26);ctx.fillStyle=OUT.roofSnow;rr(ctx,x+w*0.68-2,top-14,19,6,2);ctx.fill();}
      ctx.fillStyle=OUT.roofFront;poly(ctx,[[x-7,eave],[x+w/2,apex],[x+w+7,eave]]);ctx.fill();
      ctx.strokeStyle=OUT.roofSnow;ctx.lineWidth=7;ctx.lineJoin='round';ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(x-7,eave);ctx.lineTo(x+w/2,apex);ctx.lineTo(x+w+7,eave);ctx.stroke();
      ctx.fillStyle=OUT.roofFront;poly(ctx,[[x+2,eave+2],[x+w/2,apex+12],[x+w-2,eave+2]]);ctx.fill();
    }else{
      const eave=top+10;
      ctx.fillStyle=OUT.roofBack;ctx.fillRect(x,eave,w,640-eave);
      ctx.fillStyle=OUT.roofSnow;rr(ctx,x-1,top,w+2,11,4);ctx.fill();
      for(let d=0;d<4;d++){const dx=x+10+d*(w-20)/3;ctx.fillStyle=OUT.roofSnow;rr(ctx,dx-3,top+9,6,5+((i+d)%2)*3,2.5);ctx.fill();}
    }
    const n=lit|0;if(n>0){
      const eaveY=(kind==='gable')?top+16:top+10;
      const wy=eaveY+16, start=x+w/2-(n*18-8)/2;
      for(let k=0;k<n;k++){ctx.fillStyle=rgba(OUT.lit.c,OUT.lit.a);rr(ctx,start+k*18,wy,OUT.lit.w,OUT.lit.h,2);ctx.fill();}
    }
  });
  // 3 parallax snow layers
  for(let li=0;li<SNOW.length;li++){
    const L=SNOW[li];ctx.fillStyle=`rgba(238,243,236,${L.a})`;ctx.beginPath();
    for(const p of SNOW_P[li]){const q=snowPos(p,L,t);const rad=lerp(L.r[0],L.r[1],p.rr);ctx.moveTo(q.x+rad,q.y);ctx.arc(q.x,q.y,rad,0,PI2);}
    ctx.fill();
  }
  ctx.restore();
}

// ───────────────────────────── 6. ROOM SHELL ─────────────────────────────
function wallPath(ctx){
  // extended 40 px left/right so the finale push-in (2.5 % about 960,890) never exposes a gap
  ctx.beginPath();ctx.rect(-40,ROOM.wall.y,2000,ROOM.wall.h);
  const [x,y,w,h]=OUT.win;rrAdd(ctx,x,y,w,h,ROOM.winFrame.r);ctx.closePath();
}
function drawRoomShell(ctx,t,wt){
  const [x0,y0,ww,wh]=OUT.win, F=ROOM.winFrame;
  const wallCol=lerpHex(PAL.wall,PAL.wallWarm,wt);
  const dadoCol=lerpHex(PAL.dado,PAL.dadoWarm,wt);
  const skirtCol=lerpHex(PAL.skirt,PAL.skirtWarm,wt);
  const floorCol=lerpHex(PAL.floor,PAL.floorWarm,wt);
  const floorSh=lerpHex(PAL.floorShade,PAL.floorShadeWarm,wt);
  const trimCol=lerpHex(PAL.trim,PAL.trimWarm,wt);
  const trimSh=lerpHex(PAL.trimShade,'#B9AD94',wt);
  // ceiling beam + lip
  ctx.fillStyle=lerpHex('#173C46','#224E48',wt);ctx.fillRect(-40,-30,2000,ROOM.ceil.h+30);
  ctx.fillStyle=lerpHex(PAL.ceilLip,'#346660',wt);ctx.fillRect(-40,ROOM.ceil.lipY,2000,ROOM.ceil.lipH);
  ctx.fillStyle='rgba(255,255,255,0.05)';ctx.fillRect(-40,ROOM.ceil.lipY,2000,2);
  // wall with window hole
  wallPath(ctx);ctx.fillStyle=wallCol;ctx.fill('evenodd');
  ctx.fillStyle='rgba(8,26,32,0.10)';ctx.fillRect(1580,56,18,834);
  // dado band
  ctx.fillStyle=dadoCol;ctx.fillRect(-40,ROOM.dado.y,2000,ROOM.dado.h);
  ctx.fillStyle='rgba(255,255,255,0.05)';ctx.fillRect(-40,ROOM.dado.y,2000,3);
  // skirting
  ctx.fillStyle=skirtCol;ctx.fillRect(-40,ROOM.skirt.y,2000,ROOM.skirt.h);
  ctx.fillStyle='rgba(255,255,255,0.09)';ctx.fillRect(-40,ROOM.skirt.y,2000,2);
  ctx.fillStyle='rgba(6,20,26,0.22)';ctx.fillRect(-40,ROOM.skirt.y+ROOM.skirt.h-2,2000,2);
  // floor planks + joints + bay stripe
  ctx.fillStyle=floorCol;ctx.fillRect(-40,ROOM.floor.y,2000,ROOM.floor.h);
  ctx.fillStyle=rgba('#0B2028',0.25);ctx.fillRect(-40,ROOM.floor.y,2000,2);
  ctx.fillStyle=floorSh;
  for(const jx of ROOM.floor.jointsX)ctx.fillRect(jx-ROOM.floor.jointW/2,ROOM.floor.y+2,ROOM.floor.jointW,ROOM.floor.h-2);
  const bs=ROOM.bayStripe;
  ctx.fillStyle=rgba(bs.c,bs.a);
  for(let x=bs.x0;x<bs.x1;x+=bs.dash+bs.gap){const w=Math.min(bs.dash,bs.x1-x);rr(ctx,x,bs.y,w,bs.h,2.5);ctx.fill();}
  // sub-floor slab + joists
  ctx.fillStyle=PAL.slab;ctx.fillRect(-40,ROOM.slab.y,2000,ROOM.slab.h);
  ctx.fillStyle=PAL.slabEdge;ctx.fillRect(-40,ROOM.slab.y,2000,ROOM.slab.edgeH);
  const J=ROOM.joists;
  for(let x=J.x0;x<1920;x+=J.step){ctx.fillStyle=PAL.slabEdge;rr(ctx,x,J.y,J.w,J.h,4);ctx.fill();}
  ctx.fillStyle='rgba(0,0,0,0.18)';ctx.fillRect(-40,ROOM.slab.y+ROOM.slab.edgeH,2000,10);
  // left bay jamb
  ctx.fillStyle=ROOM.bayJamb.c;ctx.fillRect(0,ROOM.bayJamb.y,ROOM.bayJamb.w,ROOM.bayJamb.h);
  ctx.fillStyle=ROOM.bayJamb.shade;ctx.fillRect(12,ROOM.bayJamb.y,6,ROOM.bayJamb.h);
  // glass tint + dark interior mullions + transom
  ctx.fillStyle=F.glassTint;rr(ctx,x0,y0,ww,wh,F.r);ctx.fill();
  for(const mx of F.mullionsX){
    ctx.fillStyle=PAL.mullion;ctx.fillRect(mx-F.barW/2,y0,F.barW,wh);
    ctx.fillStyle=PAL.mullionShade;ctx.fillRect(mx+F.barW/2-4,y0,4,wh);
    ctx.fillStyle='rgba(255,255,255,0.05)';ctx.fillRect(mx-F.barW/2,y0,1.6,wh);
  }
  ctx.fillStyle=PAL.mullion;ctx.fillRect(x0,F.transomY,ww,F.barW);
  ctx.fillStyle=PAL.mullionShade;ctx.fillRect(x0,F.transomY+F.barW-4,ww,4);
  ctx.fillStyle='rgba(255,255,255,0.05)';ctx.fillRect(x0,F.transomY,ww,1.6);
  // cream outer frame ring
  ctx.beginPath();rrAdd(ctx,x0-F.frameW,y0-F.frameW,ww+2*F.frameW,wh+2*F.frameW,F.r+F.frameW);
  rrAdd(ctx,x0,y0,ww,wh,F.r);ctx.fillStyle=trimCol;ctx.fill('evenodd');
  ctx.save();
  ctx.beginPath();rrAdd(ctx,x0-F.frameW,y0-F.frameW,ww+2*F.frameW,wh+2*F.frameW,F.r+F.frameW);
  rrAdd(ctx,x0,y0,ww,wh,F.r);ctx.clip('evenodd');
  ctx.fillStyle=trimSh;
  ctx.fillRect(x0+ww-F.frameW-1,y0-F.frameW,F.frameW+2,wh+2*F.frameW+4);
  ctx.fillRect(x0-F.frameW,y0+wh-1,ww+2*F.frameW+4,F.frameW+4);
  ctx.fillStyle='rgba(255,255,255,0.16)';ctx.fillRect(x0,y0-F.frameW,ww,2.5);ctx.fillRect(x0-F.frameW,y0,F.frameW,wh);
  ctx.restore();
  // sill
  const sy=y0+wh+F.frameW, sw=ww+2*F.frameW;
  ctx.fillStyle='rgba(8,24,30,0.22)';ctx.fillRect(x0-F.frameW,sy+F.sillH,sw,6);
  ctx.fillStyle=trimSh;rr(ctx,x0-F.frameW,sy-1,sw,F.sillH,4);ctx.fill();
  ctx.fillStyle=trimCol;rr(ctx,x0-F.frameW,sy-1,sw,F.sillH-5,[4,4,3,3]);ctx.fill();
}

// ───────────────────────────── 7. RIGHT-WALL DECOR: GARLAND + CLOCK ─────────────────────────────
function garlandPt(u){const p=WALL_GARLAND.pts;return[qbez(p[0][0],p[1][0],p[2][0],u),qbez(p[0][1],p[1][1],p[2][1],u)];}
function drawGarland(ctx,t,wt){
  const sp=lerpHex(PAL.spruce,PAL.spruceWarm,wt*0.6),sd=PAL.spruceDark;
  for(let i=0;i<=16;i++){const p=garlandPt(i/16);ctx.fillStyle='rgba(8,24,30,0.16)';circ(ctx,p[0]+4,p[1]+10,11);ctx.fill();}
  for(let i=0;i<=24;i++){const u=i/24,p=garlandPt(u);const rad=12+3*Math.sin(i*2.3);
    ctx.fillStyle=(i%2)?sp:sd;circ(ctx,p[0],p[1]+2*Math.sin(i*1.7),rad);ctx.fill();}
  for(let i=0;i<=24;i+=2){const p=garlandPt(i/24);ctx.fillStyle=rgba(PAL.spruceLight,0.5);circ(ctx,p[0]-4,p[1]-5,5);ctx.fill();}
}
function drawGarlandBulbs(ctx,t){
  WALL_GARLAND.bulbsU.forEach((u,i)=>{
    const p=garlandPt(u),bx=p[0],by=p[1]+10;
    const a=18.25+0.06*i,lv=clamp(S(t,a,a+0.12)*(1+0.09*Math.sin(PI2*0.48*(t-18.80)+i)));
    ctx.fillStyle=PAL.spruceDark;rr(ctx,bx-3,by-9,6,5,2);ctx.fill();
    if(lv>0.01){ctx.fillStyle=gradGlow(ctx,bx,by,22,[[0,rgba('#FFD98A',0.55*lv)],[1,rgba('#FFD98A',0)]]);circ(ctx,bx,by,22);ctx.fill();}
    ctx.fillStyle=lerpHex('#9FA28D','#FFD06A',lv);circ(ctx,bx,by,6.2);ctx.fill();
    if(lv>0.05){ctx.fillStyle=rgba('#FFF0C8',0.7*lv);circ(ctx,bx-2,by-2,2.1);ctx.fill();}
  });
}
function drawClock(ctx,t,wt){
  const C=CLOCK,cx=C.cx,cy=C.cy,r=C.r;
  ctx.fillStyle='rgba(8,24,30,0.22)';circ(ctx,cx+5,cy+7,r+C.rimW+2);ctx.fill();
  const wood=lerpHex(PAL.wood,'#C98A58',wt*0.6),woodS=lerpHex(PAL.woodShade,'#A56C42',wt*0.6);
  ctx.fillStyle=wood;circ(ctx,cx,cy,r+C.rimW);ctx.fill();
  ctx.save();circ(ctx,cx,cy,r+C.rimW);ctx.clip();ctx.fillStyle=woodS;ctx.fillRect(cx+16,cy-70,80,140);ctx.fillRect(cx-70,cy+28,140,44);ctx.restore();
  const face=lerpHex('#EFE3CB','#F4E6C6',wt);
  ctx.fillStyle='#DDD0B6';circ(ctx,cx,cy,r);ctx.fill();
  ctx.save();circ(ctx,cx,cy,r);ctx.clip();ctx.fillStyle=face;circ(ctx,cx-12,cy-6,r);ctx.fill();ctx.restore();
  ctx.strokeStyle=PAL.ink;ctx.lineCap='round';
  for(let k=0;k<12;k++){const a=k*PI2/12-Math.PI/2,c=Math.cos(a),s=Math.sin(a),big=k%3===0;
    ctx.lineWidth=big?4:2.2;seg(ctx,cx+c*39,cy+s*39,cx+c*45,cy+s*45);}
  const minutes=C.minStart+(C.minEnd-C.minStart)*S(t,C.t0,C.t1);
  const hrAng=(((17%12)+minutes/60)/12)*PI2-Math.PI/2,minAng=(minutes/60)*PI2-Math.PI/2;
  ctx.strokeStyle=PAL.ink;
  ctx.lineWidth=STROKE.clockHand;seg(ctx,cx,cy,cx+Math.cos(hrAng)*24,cy+Math.sin(hrAng)*24);
  ctx.lineWidth=3.4;seg(ctx,cx,cy,cx+Math.cos(minAng)*35,cy+Math.sin(minAng)*35);
  ctx.fillStyle=PAL.ink;circ(ctx,cx,cy,4.4);ctx.fill();
  ctx.fillStyle=face;circ(ctx,cx,cy,1.7);ctx.fill();
}

// ───────────────────────────── 8. CONTACT SHADOWS ─────────────────────────────
function drawShadows(ctx,t){
  ctx.fillStyle='rgba(8,24,30,0.30)';
  ell(ctx,TREE.cx,894,214,11);ctx.fill();
  ell(ctx,1532,894,214,10);ctx.fill();
  ell(ctx,stoolX(t),894,46,7);ctx.fill();
  if(t>=LOADER.tShow){const lx=loaderX(t);ell(ctx,lx-172.5,894,95,9);ctx.fill();ell(ctx,lx+157.5,894,95,9);ctx.fill();}
  for(const id of ['dasha','igor','olya','zhenya']){ell(ctx,moveX(id,t),894,50,7);ctx.fill();}
}

// ───────────────────────────── 9. TREE ─────────────────────────────
function tierBuild(ctx,tr){
  const cx=TREE.cx,hw=tr.hw,yB=tr.yBase,yT=tr.yTop,n=tr.lobes,amp=10,step=2*hw/n;
  ctx.beginPath();ctx.moveTo(cx,yT);
  ctx.quadraticCurveTo(cx-hw*0.60,lerp(yT,yB,0.52),cx-hw,yB);
  for(let k=0;k<n;k++){const xa=cx-hw+k*step,xb=xa+step;
    ctx.quadraticCurveTo((xa+xb)/2,yB+2*amp,xb,yB);}
  ctx.quadraticCurveTo(cx+hw*0.60,lerp(yT,yB,0.52),cx,yT);
  ctx.closePath();
}
function bulbOn(y,t){
  const a=17.95+0.75*clamp((y-205)/620);
  return S(t,a,a+0.12)*(1+0.09*Math.sin(PI2*0.48*(t-18.80)+y*0.015)*S(t,18.80,19.60));
}
// treetop bounce at star seating: star and top tier share it (17.90–18.70)
function treeBounce(t){
  if(t<17.90||t>=18.70)return 0;
  const d=t-17.90;return 5*Math.exp(-6*d)*Math.sin(PI2*2.2*d);
}
function drawOrnament(ctx,kind,r,col,sh,idx){
  if(kind==='ball'){
    ctx.fillStyle=col;circ(ctx,0,0,r);ctx.fill();
    ctx.save();circ(ctx,0,0,r);ctx.clip();ctx.fillStyle=sh;circ(ctx,r*0.34,r*0.34,r*0.95);ctx.fill();ctx.restore();
    ctx.fillStyle=rgba('#FFFFFF',0.16);circ(ctx,-r*0.34,-r*0.36,r*0.2);ctx.fill();
    ctx.fillStyle=PAL.cream;rr(ctx,-r*0.30,-r-2.5,r*0.60,r*0.36,2);ctx.fill();
  }else if(kind==='gear'){
    const n=8,ro=r,ri=r*0.76;
    ctx.beginPath();
    for(let i=0;i<n;i++){const a=i*PI2/n,w=PI2/n;
      const pts=[[ri,a-w*0.30],[ri,a-w*0.20],[ro,a-w*0.13],[ro,a+w*0.13],[ri,a+w*0.20],[ri,a+w*0.30]];
      for(let j=0;j<pts.length;j++){const r2=pts[j][0],aa=pts[j][1],x=Math.cos(aa)*r2,y=Math.sin(aa)*r2;if(i===0&&j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}}
    ctx.closePath();ctx.moveTo(r*0.34,0);ctx.arc(0,0,r*0.34,0,PI2,true);
    ctx.fillStyle=col;ctx.fill('evenodd');
    ctx.save();ctx.clip('evenodd');ctx.fillStyle=sh;circ(ctx,r*0.30,r*0.32,r);ctx.fill();ctx.restore();
  }else if(kind==='nut'){
    ctx.beginPath();for(let i=0;i<6;i++){const a=i*PI2/6+PI2/12,x=Math.cos(a)*r,y=Math.sin(a)*r;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.closePath();
    ctx.moveTo(r*0.46,0);ctx.arc(0,0,r*0.46,0,PI2,true);
    ctx.fillStyle=col;ctx.fill('evenodd');
    ctx.save();ctx.clip('evenodd');ctx.fillStyle=sh;circ(ctx,r*0.28,r*0.30,r);ctx.fill();ctx.restore();
  }else if(kind==='bearing'){
    ctx.beginPath();ctx.arc(0,0,r,0,PI2);ctx.arc(0,0,r*0.60,0,PI2,true);ctx.fillStyle=col;ctx.fill('evenodd');
    ctx.save();ctx.beginPath();ctx.arc(0,0,r,0,PI2);ctx.arc(0,0,r*0.60,0,PI2,true);ctx.clip('evenodd');ctx.fillStyle=sh;ctx.fillRect(-r,-r,2*r,r*1.05);ctx.restore();
    for(let i=0;i<6;i++){const a=i*PI2/6+0.3,x=Math.cos(a)*r*0.80,y=Math.sin(a)*r*0.80;
      ctx.fillStyle=sh;circ(ctx,x+0.8,y+1.2,r*0.13);ctx.fill();ctx.fillStyle=col;circ(ctx,x,y,r*0.13);ctx.fill();}
    ctx.beginPath();ctx.arc(0,0,r*0.48,0,PI2);ctx.arc(0,0,r*0.30,0,PI2,true);ctx.fillStyle=col;ctx.fill('evenodd');
  }else if(kind==='tractor'){
    const s=r/19;ctx.save();ctx.scale(s,s);
    ctx.fillStyle=col;rr(ctx,-20,-4,22,12,4);ctx.fill();rr(ctx,-6,-16,18,20,3);ctx.fill();rr(ctx,-14,-14,8,10,2);ctx.fill();ctx.fillRect(14,-8,3,7);
    ctx.fillStyle=PAL.cream;rr(ctx,-2,-13,10,8,2);ctx.fill();
    ctx.fillStyle=PAL.ink;circ(ctx,-10,8,10);ctx.fill();circ(ctx,13,10,6);ctx.fill();
    ctx.fillStyle=PAL.cream;circ(ctx,-10,8,4.5);ctx.fill();circ(ctx,13,10,2.8);ctx.fill();
    ctx.fillStyle=sh;ctx.fillRect(-20,2,22,2);
    ctx.restore();
  }
}
function drawTree(ctx,t,wt){
  const cx=TREE.cx,f=TREE.floorY,st=TREE.stand,tk=TREE.trunk;
  const tb=treeBounce(t);
  // stand base
  ctx.fillStyle=PAL.trunk;rr(ctx,cx-st.w/2,f-st.h,st.w,st.h,[12,12,5,5]);ctx.fill();
  ctx.save();rr(ctx,cx-st.w/2,f-st.h,st.w,st.h,[12,12,5,5]);ctx.clip();
  ctx.fillStyle=PAL.trunkShade;ctx.fillRect(cx+16,f-st.h,st.w,st.h);ctx.fillRect(cx-st.w/2,f-8,st.w,8);ctx.restore();
  // trunk
  ctx.fillStyle=PAL.trunk;poly(ctx,[[cx-tk.hw0,tk.y0],[cx+tk.hw0,tk.y0],[cx+tk.hw1,tk.y1],[cx-tk.hw1,tk.y1]]);ctx.fill();
  ctx.save();poly(ctx,[[cx-tk.hw0,tk.y0],[cx+tk.hw0,tk.y0],[cx+tk.hw1,tk.y1],[cx-tk.hw1,tk.y1]]);ctx.clip();
  ctx.fillStyle=PAL.trunkShade;ctx.fillRect(cx+5,tk.y0,40,tk.y1-tk.y0);ctx.restore();
  // collar
  ctx.fillStyle=PAL.trunk;rr(ctx,cx-st.collarW/2,f-st.h-st.collarH+2,st.collarW,st.collarH,4);ctx.fill();
  ctx.save();rr(ctx,cx-st.collarW/2,f-st.h-st.collarH+2,st.collarW,st.collarH,4);ctx.clip();
  ctx.fillStyle=PAL.trunkShade;ctx.fillRect(cx+6,f-st.h-st.collarH,40,st.collarH+6);ctx.restore();
  // 5 spruce tiers (bottom -> top); the top tier takes the seating bounce
  const base=lerpHex(PAL.spruce,PAL.spruceWarm,wt);
  for(let i=0;i<TREE.tiers.length;i++){
    const raw=TREE.tiers[i],tr=(i===4&&tb!==0)?{yBase:raw.yBase+tb,yTop:raw.yTop+tb,hw:raw.hw,lobes:raw.lobes}:raw;
    tierBuild(ctx,tr);ctx.fillStyle=base;ctx.fill();
    ctx.save();tierBuild(ctx,tr);ctx.clip();
    ctx.fillStyle=PAL.spruceDark;ctx.fillRect(cx+0.06*tr.hw,tr.yTop-4,tr.hw,tr.yBase-tr.yTop+40);
    ctx.fillStyle=rgba(PAL.spruceLight,0.28);ctx.fillRect(cx-tr.hw,tr.yTop,tr.hw*0.62,tr.yBase-tr.yTop+40);
    ctx.restore();
  }
  // 16 ornaments
  ORN.forEach((o,idx)=>{
    const P=ORN_POS[idx];const bob=0.8*Math.sin(PI2*0.35*t+P.tw*6.0);
    const y=P.y+(o[0]===4?tb:0)+bob;
    ctx.save();ctx.translate(P.x,y);ctx.rotate(0.05*Math.sin(PI2*0.25*t+P.tw*4));drawOrnament(ctx,o[3],o[4],o[5],o[6],idx);ctx.restore();
  });
  // 5 garland strings + 32 bulbs (row 0 rides the top-tier bounce)
  BULBS.rows.forEach((row,ri)=>{
    const [dx0,y0r,dx1,y1r,sag,cnt]=row;const dy=ri===0?tb:0;const x0=cx+dx0,x1=cx+dx1,y0=y0r+dy,y1=y1r+dy;
    const mx=(x0+x1)/2,my=(y0+y1)/2+2*sag;
    ctx.strokeStyle=lerpHex('#1F4A3E',PAL.spruceDark,0.4);ctx.lineWidth=STROKE.string;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(x0,y0);ctx.quadraticCurveTo(mx,my,x1,y1);ctx.stroke();
    for(let i=0;i<cnt;i++){
      const q=(i+0.5)/cnt,bx=qbez(x0,mx,x1,q),by=qbez(y0,my,y1,q);
      const lv=bulbOn(by,t),col=BULBS.on[(i+ri)%3];
      ctx.fillStyle=PAL.spruceDark;rr(ctx,bx-2.6,by-9,5.2,4.5,1.5);ctx.fill();
      if(lv>0.01){ctx.fillStyle=gradGlow(ctx,bx,by,BULBS.glowR,[[0,rgba(col,0.58*clamp(lv))],[0.5,rgba(col,0.20*clamp(lv))],[1,rgba(col,0)]]);circ(ctx,bx,by,BULBS.glowR);ctx.fill();}
      ctx.fillStyle=lerpHex(BULBS.off,col,clamp(lv));circ(ctx,bx,by,BULBS.r);ctx.fill();
      if(lv>0.05){ctx.fillStyle=rgba('#FFFFFF',0.5*clamp(lv));circ(ctx,bx-1.6,by-1.8,1.8);ctx.fill();}
    }
  });
}

// ───────────────────────────── 10. PROPS: STOOL, CRATES, MUGS, MANDARINS, BOX, STAR, RIBBON ─────────────────────────────
function stoolX(t){ return lerp(1235,1310,S(t,5.20,5.85)); }
function drawStool(ctx,t){
  const sx=stoolX(t),fy=FILM.FLOOR_Y,st=STOOL,hw=st.w/2;
  ctx.save();ctx.translate(sx,fy);
  ctx.lineCap='round';
  for(const s of [-1,1]){
    const xt=s*(hw-9),xb=s*(hw-2);
    ctx.strokeStyle=st.c;ctx.lineWidth=st.legW;seg(ctx,xt,-st.h+5,xb,0);
    ctx.strokeStyle=st.shade;ctx.lineWidth=4;seg(ctx,xt+3,-st.h+7,xb+3.5,-2);
  }
  for(const [ty,tw] of [[-st.h,st.w],[-36,st.w-4]]){
    ctx.fillStyle=st.c;rr(ctx,-tw/2,ty,tw,st.treadH,3);ctx.fill();
    ctx.save();rr(ctx,-tw/2,ty,tw,st.treadH,3);ctx.clip();
    ctx.fillStyle=st.shade;ctx.fillRect(tw/2-10,ty,10,st.treadH);ctx.fillRect(-tw/2,ty+st.treadH-3.5,tw,4);
    ctx.fillStyle='rgba(255,255,255,0.14)';ctx.fillRect(-tw/2+1,ty,tw-2,2);
    ctx.restore();
  }
  ctx.restore();
}
function drawCrates(ctx,t,wt){
  for(const c of CRATES){
    const x=c.x,w=c.w,h=c.h,by=c.y,top=by-h;
    if(c.kind==='wood'){
      // crate at 1615: plain wood, no stencil (H: removed "2027")
      ctx.fillStyle=c.c;rr(ctx,x,top,w,h,4);ctx.fill();
      ctx.save();rr(ctx,x,top,w,h,4);ctx.clip();
      ctx.fillStyle=c.shade;ctx.fillRect(x+w-14,top,14,h);ctx.fillRect(x,by-9,w,9);
      ctx.fillStyle=rgba('#5A3A22',0.45);
      ctx.fillRect(x,top+h*0.33,w,3);ctx.fillRect(x,top+h*0.66,w,3);
      ctx.fillRect(x+11,top,7,h);ctx.fillRect(x+w-24,top,7,h);
      ctx.fillStyle='rgba(255,255,255,0.10)';ctx.fillRect(x,top,w,3);
      ctx.fillStyle=rgba('#5A3A22',0.30);ctx.fillRect(x+30,top+h*0.40,26,4);ctx.fillRect(x+w-58,top+h*0.72,24,4);
      ctx.restore();
    }else if(c.kind==='gift'){
      ctx.fillStyle=c.c;rr(ctx,x,top+9,w,h-9,4);ctx.fill();
      ctx.save();rr(ctx,x,top+9,w,h-9,4);ctx.clip();
      ctx.fillStyle=c.shade;ctx.fillRect(x+w-11,top+9,11,h-9);
      ctx.fillStyle=c.ribbon;ctx.fillRect(x+w/2-6,top+9,12,h-9);
      ctx.fillStyle='rgba(8,24,30,0.14)';ctx.fillRect(x+w/2+1,top+9,5,h-9);
      ctx.restore();
      ctx.fillStyle=c.c;rr(ctx,x-3,top,w+6,12,3);ctx.fill();
      ctx.save();rr(ctx,x-3,top,w+6,12,3);ctx.clip();ctx.fillStyle=c.shade;ctx.fillRect(x+w-8,top,14,12);ctx.fillStyle=c.ribbon;ctx.fillRect(x+w/2-6,top,12,12);ctx.fillStyle='rgba(255,255,255,0.16)';ctx.fillRect(x-3,top,w+6,2.5);ctx.restore();
      const bx=x+w/2,byy=top-1;
      ctx.fillStyle=c.ribbon;ell(ctx,bx-8,byy-4,9,6,0.5);ctx.fill();ell(ctx,bx+8,byy-4,9,6,-0.5);ctx.fill();
      ctx.fillStyle=shadeC(c.ribbon,0.16);ell(ctx,bx-5,byy-2.5,4.5,3,0.5);ctx.fill();ell(ctx,bx+5,byy-2.5,4.5,3,-0.5);ctx.fill();
      ctx.fillStyle=c.ribbon;circ(ctx,bx,byy-2,4);ctx.fill();
    }else if(c.kind==='tray'){
      ctx.fillStyle=c.c;rr(ctx,x,top,w,h,5);ctx.fill();
      ctx.save();rr(ctx,x,top,w,h,5);ctx.clip();
      ctx.fillStyle=c.shade;ctx.fillRect(x+w-10,top,10,h);ctx.fillRect(x,by-7,w,7);
      ctx.fillStyle=rgba('#3A2416',0.55);ctx.fillRect(x+5,top+8,w-10,3);ctx.fillRect(x+5,top+24,w-10,3);
      ctx.fillStyle='rgba(255,255,255,0.10)';ctx.fillRect(x,top,w,3);
      ctx.restore();
      ctx.fillStyle='#4A2E1C';rr(ctx,x+5,top-1,w-10,9,3);ctx.fill();
      drawMandarin(ctx,x+15,top-9,-10,11,1);
      drawMug(ctx,x+36,top+1,'#F6E9D2',t,1,0.86,0.8,1);
      drawMandarin(ctx,x+58,top-8,14,11,1);
    }
  }
}
function mugShade(col){return col==='#9E2F3C'?'#7A2230':col==='#F08A32'?'#CC6A20':'#CDBD9E';}
// handleSide: +1 = handle on the right, -1 = handle on the left (mirrored)
function drawMug(ctx,hx,hy,col,t,pop=1,sc=1,steamAmt=1,handleSide=1){
  if(pop<=0.001)return;
  ctx.save();ctx.translate(hx,hy);ctx.scale(sc*pop*handleSide,sc*pop);
  const sA=steamAmt*MUG.steamA*2.1;
  if(sA>0.01){
    ctx.strokeStyle=`rgba(246,233,210,${Math.min(0.62,sA)})`;ctx.lineWidth=2.6;ctx.lineCap='round';
    for(let i=0;i<2;i++){
      const ox=i?5:-4,ph=i*1.9+hx*0.013,sway=4.5*Math.sin(PI2*0.42*t+ph);
      ctx.beginPath();ctx.moveTo(ox,-31);ctx.bezierCurveTo(ox+sway,-39,ox-sway,-46,ox+sway*0.6,-56);ctx.stroke();
    }
  }
  const sh=mugShade(col);
  ctx.lineCap='round';
  ctx.strokeStyle=sh;ctx.lineWidth=4.6;ctx.beginPath();ctx.arc(11,-13,MUG.handleR,-1.25,1.25);ctx.stroke();
  ctx.strokeStyle=col;ctx.lineWidth=4.4;ctx.beginPath();ctx.arc(11,-13,MUG.handleR,-1.12,1.12);ctx.stroke();
  ctx.fillStyle=col;rr(ctx,-12,-26,24,26,[3,3,8,8]);ctx.fill();
  ctx.save();rr(ctx,-12,-26,24,26,[3,3,8,8]);ctx.clip();ctx.fillStyle=sh;ctx.fillRect(3,-26,9,26);ctx.fillStyle='rgba(255,255,255,0.16)';ctx.fillRect(-10,-24,3.5,20);ctx.restore();
  ctx.fillStyle=sh;ell(ctx,0,-26,12,3.6);ctx.fill();
  ctx.fillStyle='#E8DCC4';ell(ctx,0,-26.6,10.6,2.8);ctx.fill();
  ctx.fillStyle=col==='#9E2F3C'?'#5E2A32':'#8B5A36';ell(ctx,0,-26.4,8.6,1.9);ctx.fill();
  ctx.restore();
}
// hand-held mug: body centred on the grip point (so Даша/Игорь rims meet at 27.45); handle toward the body
// side=+1 right hand (handle left), side=-1 left hand (handle right)
function drawHeldMug(ctx,hx,hy,col,t,pop,side=1,sc=1){
  if(pop<=0.001)return;
  drawMug(ctx,hx,hy+6,col,t,pop,sc,1,-side);
}
function drawMandarin(ctx,x,y,rot,r,sq=1){
  ctx.save();ctx.translate(x,y);ctx.rotate(R2(rot));ctx.scale(sq,sq);
  ctx.fillStyle=MANDARIN.c;circ(ctx,0,0,r);ctx.fill();
  ctx.save();circ(ctx,0,0,r);ctx.clip();
  ctx.fillStyle=MANDARIN.shade;circ(ctx,r*0.5,r*0.38,r*1.02);ctx.fill();
  ctx.fillStyle=MANDARIN.c;circ(ctx,-r*0.10,-r*0.08,r*0.90);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,0.20)';circ(ctx,-r*0.34,-r*0.38,r*0.2);ctx.fill();
  ctx.restore();
  ctx.fillStyle='#4E6B35';rr(ctx,-r*0.10,-r*1.04,2.2,4,1);ctx.fill();
  ctx.fillStyle=MANDARIN.leaf;ell(ctx,r*0.38,-r*0.95,r*0.40,r*0.16,-0.38);ctx.fill();
  ctx.restore();
}

// H. star box: 112×64, PT Mono 20 px, two centred lines, 21 px leading; held at [dashaX+4, 738]; arcs to floor x 800 base 890
function boxState(t){
  if(t<12.75){return {x:moveX('dasha',t)+4,by:STAR_BOX.cy+STAR_BOX.h/2,open:0};}
  const u=S(t,12.75,13.25);
  return {x:lerp(884,800,u),by:lerp(770,890,u)-30*Math.sin(PI*u),open:S(t,12.72,12.95)};
}
function drawStarBox(ctx,t,part){
  const B=STAR_BOX,Q_=boxState(t),w=B.w,h=B.h,by=Q_.by,top=by-h,x=Q_.x,left=x-w/2,op=Q_.open;
  if(part==='back'){
    ctx.fillStyle=B.inner;rr(ctx,left+5,top-3,w-10,h*0.5,4);ctx.fill();
    ctx.fillStyle=B.shade;
    ctx.save();ctx.translate(left+5,top-1);ctx.rotate(R2(-16-26*op));rr(ctx,0,-B.flapH,w*0.45,B.flapH,4);ctx.fill();ctx.restore();
    ctx.save();ctx.translate(left+w-5,top-1);ctx.rotate(R2(16+26*op));rr(ctx,-w*0.45,-B.flapH,w*0.45,B.flapH,4);ctx.fill();ctx.restore();
  }else{
    ctx.fillStyle=B.c;rr(ctx,left,top,w,h,5);ctx.fill();
    ctx.save();rr(ctx,left,top,w,h,5);ctx.clip();
    ctx.fillStyle=B.shade;ctx.fillRect(left+w-15,top,15,h);ctx.fillRect(left,by-10,w,10);
    ctx.fillStyle='rgba(255,255,255,0.12)';ctx.fillRect(left,top,w,3);
    ctx.restore();
    // front flaps folded over the front face
    ctx.fillStyle=B.c;
    ctx.save();ctx.translate(left+4,top+2);ctx.rotate(R2(6+34*op));rr(ctx,0,0,w*0.44,13,4);ctx.fill();ctx.restore();
    ctx.save();ctx.translate(left+w-4,top+2);ctx.rotate(R2(-6-34*op));rr(ctx,-w*0.44,0,w*0.44,13,4);ctx.fill();ctx.restore();
    ctx.fillStyle='rgba(0,0,0,0.10)';ctx.fillRect(left,top+2,w,2);
    // stencil: two centred PT Mono 20 px lines, 21 px leading
    drawStencil(ctx,B.stencil[0],x,top+B.lead*1.8,'stBox',TYPE.stBox.maxW,'rgba(18,48,58,0.78)','center');
    drawStencil(ctx,B.stencil[1],x,top+B.lead*1.8+B.lead,'stBox',TYPE.stBox.maxW,'rgba(18,48,58,0.78)','center');
  }
}

// G. star, ribbon loop, treetop bounce
function starAngle(t){
  let a=0;
  if(t>=12.70){const d=t-12.70;a+=5*Math.exp(-1.6*d)*Math.sin(PI2*0.9*d)*(1-S(t,16.10,16.90));}
  if(t>=13.20&&t<=16.90){a+=4.5*S(t,13.20,13.90)*(1-S(t,16.10,16.90))*Math.sin(PI2*0.55*(t-13.20));}
  if(t>=17.15&&t<=17.60){const d=t-17.15;a+=3.5*Math.exp(-7*d)*Math.sin(PI2*1.8*d)*(1-S(t,17.45,17.60));}
  return a;
}
function starPos(t){
  if(t<12.15){
    const b=boxState(t),lift=22*S(t,7.70,8.35);
    return [b.x,b.by-STAR_BOX.h/2-30-lift]; // box centre −30, lifted a further 22 px
  }
  if(t<12.70){
    const u=S(t,12.15,12.70);
    return [qbez(884,830,770,u),qbez(686,650,690,u)];
  }
  if(t<17.90){
    const H=hookPoint(t),a=R2(starAngle(t));
    return [H[0]+STAR.hang*Math.sin(a),H[1]+STAR.hang*Math.cos(a)];
  }
  return [1520,205+treeBounce(t)];
}
function starRot(t){ return (t>=12.70&&t<17.90)?-starAngle(t):0; }
function starGlow(t){
  if(t<17.90)return t<12.70?0.14:0.22;
  return 0.72*S(t,17.90,18.18)*(1+0.30*Math.exp(-3.5*(t-17.90)))*(1+0.08*Math.sin(PI2*0.48*(t-18.80)));
}
function starPath(ctx,R,ri,n=5){
  ctx.beginPath();
  for(let i=0;i<n*2;i++){const a=-Math.PI/2+i*Math.PI/n,r=(i%2===0)?R:ri,x=Math.cos(a)*r,y=Math.sin(a)*r;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
  ctx.closePath();
}
function drawStar(ctx,t){
  const p=starPos(t);if(!p)return;
  const R=STAR.R,ri=STAR.ri;
  ctx.save();ctx.translate(p[0],p[1]);ctx.rotate(R2(starRot(t)));
  starPath(ctx,R,ri);ctx.fillStyle=STAR.c;ctx.fill();
  ctx.save();starPath(ctx,R,ri);ctx.clip();
  ctx.fillStyle=STAR.shade;ctx.fillRect(0,-R-2,R+4,2*R+4);
  ctx.fillStyle='rgba(201,130,30,0.55)';
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(R*0.95,-R*0.31);ctx.lineTo(R*0.59,R*0.81);ctx.closePath();ctx.fill();
  ctx.strokeStyle='rgba(255,240,179,0.35)';ctx.lineWidth=2;seg(ctx,0,-R+2,0,R*0.9);
  ctx.fillStyle=rgba(STAR.hi,0.55);
  ctx.beginPath();ctx.moveTo(0,-R);ctx.lineTo(-R*0.34,-R*0.27);ctx.lineTo(-R*0.14,-R*0.14);ctx.lineTo(-R*0.05,-R*0.44);ctx.closePath();ctx.fill();
  ctx.fillStyle=rgba('#FFFFFF',0.35);circ(ctx,-R*0.2,-R*0.46,R*0.07);ctx.fill();
  ctx.restore();
  ctx.restore();
}
// burgundy ribbon loop: stroke 5, rx 7, from the star's top point to the hook point H (or to a free end while carried)
function drawRibbonLoop(ctx,ax,ay,bx,by,rx=7){
  const dx=bx-ax,dy=by-ay,L=Math.hypot(dx,dy);
  if(L<0.8)return;
  ctx.save();ctx.translate((ax+bx)/2,(ay+by)/2);ctx.rotate(Math.atan2(dy,dx));
  const half=L/2,ry=Math.min(rx,half);
  ctx.lineWidth=5;ctx.strokeStyle=PAL.burgundyShade;
  ctx.beginPath();ctx.ellipse(1.4,1.2,half,ry,0,0,PI2);ctx.stroke();
  ctx.strokeStyle=PAL.burgundy;
  ctx.beginPath();ctx.ellipse(0,0,half,ry,0,0,PI2);ctx.stroke();
  ctx.strokeStyle='rgba(255,214,190,0.20)';ctx.lineWidth=1.6;
  ctx.beginPath();ctx.ellipse(-0.6,-0.6,Math.max(1,half-1.6),Math.max(1,ry-1.6),0,Math.PI*1.05,Math.PI*1.85);ctx.stroke();
  ctx.restore();
}

// ───────────────────────────── 11. LOADER (1.5× body, hook boom, FK Sasha) ─────────────────────────────
function loaderX(t){
  const x=clamp((t-LOADER.tIn0)/(LOADER.tIn1-LOADER.tIn0));
  return LOADER.xPark-860*Math.pow(1-x,2.4);
}
function loaderBob(t){
  const mv=1-S(t,11.10,11.50);
  const b=lerp(0.45*Math.sin(PI2*4.2*t),0.9*Math.sin(PI2*7.5*t),mv);
  return b*(1-S(t,20.00,20.80));                 // engine off for the greeting
}
function loaderRock(t){
  if(t<11.30)return 0;
  const d=t-11.30;return 0.8*Math.exp(-5*d)*Math.sin(PI2*1.6*d); // positive = nose down
}
function wheelRot(t){ return (loaderX(t)+420)/90; }
function beaconI(t){
  if(t<LOADER.tIn0)return 0;
  return (0.42+0.58*(0.5-0.5*Math.cos(PI2*LOADER.beacon.hz*t)))*(1-S(t,20.00,20.80));
}
// boom tip T(t) (F): carried at (lx+330,602); elevation-first Bezier lift; nudge; seat; high-first retract; home + bow
function boomTip(t,lx){
  if(t<13.20)return [lx+330,602];
  if(t<16.90){const u=Q(t,13.20,16.90);return [bez(770,740,1080,1494,u),bez(602,260,62,70,u)];}
  if(t<17.15)return [1494,70];
  if(t<17.45)return [lerp(1494,1520,S(t,17.15,17.45)),70];
  if(t<17.60)return [1520,70];
  if(t<17.90)return [1520,lerp(70,117,S(t,17.60,17.90))];
  if(t<18.10){const u=S(t,17.90,18.10);return [lerp(1520,1510,u),lerp(117,125,u)];}
  if(t<19.25){const u=S(t,18.10,19.25);return [bez(1510,1180,800,770,u),bez(125,60,250,602,u)];}
  return [770,602+24*(S(t,19.30,19.62)-S(t,19.68,20.05))];
}
// hook point H = T + (0,30)
function hookPoint(t){const T=boomTip(t,loaderX(t));return [T[0],T[1]+LOADER.hook.drop];}

function drawHook(ctx,x,y){
  const h=LOADER.hook;
  // head disc r13 + metal pin r5
  ctx.fillStyle=PAL.steelDark;circ(ctx,x,y,h.discR);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,0.10)';circ(ctx,x-3.2,y-3.2,h.discR*0.58);ctx.fill();
  ctx.fillStyle=PAL.metal;circ(ctx,x,y,h.pinR);ctx.fill();
  ctx.fillStyle=PAL.steelMid;circ(ctx,x+1.2,y+1.2,h.pinR*0.46);ctx.fill();
  // mustard block 20×12 at y+8..y+20
  const bw=h.blockW,bh=h.blockH,by=y+h.blockY;
  ctx.fillStyle=PAL.mustard;rr(ctx,x-bw/2,by,bw,bh,3);ctx.fill();
  ctx.save();rr(ctx,x-bw/2,by,bw,bh,3);ctx.clip();
  ctx.fillStyle=PAL.mustardShade;ctx.fillRect(x+1,by,9,bh);
  ctx.fillStyle='rgba(255,255,255,0.18)';ctx.fillRect(x-bw/2,by,bw,2.2);
  ctx.restore();
  // J-hook (metal, stroke 5, radius 8): lowest point = H = T+(0,30)
  const cy=y+h.drop-h.hookR;
  ctx.lineCap='round';ctx.lineJoin='round';
  const jpath=()=>{ctx.beginPath();ctx.moveTo(x-h.hookR,by+bh-3);ctx.lineTo(x-h.hookR,cy);ctx.arc(x,cy,h.hookR,Math.PI,-0.6,true);};
  ctx.strokeStyle=PAL.steelDark;ctx.lineWidth=h.hookLW+2.6;jpath();ctx.stroke();
  ctx.strokeStyle=PAL.metal;ctx.lineWidth=h.hookLW;jpath();ctx.stroke();
  ctx.strokeStyle=rgba('#FFFFFF',0.35);ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(x-h.hookR-1.2,by+bh);ctx.lineTo(x-h.hookR-1.2,cy+1);ctx.stroke();
}
function drawBoom(ctx,t,lx,bob){
  const L=LOADER,P=[lx+L.pivot.dx,L.pivot.dy],T=boomTip(t,lx),st=L.boom.stages;
  // dark bracket 74×64 r14 behind the boom
  ctx.fillStyle=PAL.steelDark;rr(ctx,P[0]-37,P[1]-32,74,64,14);ctx.fill();
  ctx.save();rr(ctx,P[0]-37,P[1]-32,74,64,14);ctx.clip();
  ctx.fillStyle='rgba(255,255,255,0.08)';ctx.fillRect(P[0]-37,P[1]-32,74,7);
  ctx.fillStyle='rgba(0,0,0,0.24)';ctx.fillRect(P[0]-37,P[1]+17,74,17);
  ctx.restore();
  const dx=T[0]-P[0],dy=T[1]-P[1],dist=Math.hypot(dx,dy),ang=Math.atan2(dy,dx);
  const ext=clamp(dist-st[0].len,0,900)/3;   // per inner stage
  // hydraulic lift cylinder: base scaled 1.5, attach 207 px along the boom, thickness ×1.4
  {
    const c=L.cyl,base=[lx+c.baseDx*1.5,LOADER.floorY+bob+c.baseDy*1.5],att=[P[0]+Math.cos(ang)*c.attach,P[1]+Math.sin(ang)*c.attach];
    const ux=att[0]-base[0],uy=att[1]-base[1],d=Math.hypot(ux,uy),bh=c.barrelH*1.4,rh=c.rodH*1.4;
    ctx.save();ctx.translate(base[0],base[1]);ctx.rotate(Math.atan2(uy,ux));
    const bl=Math.max(bh,Math.min(d-rh-8,d*0.58));
    ctx.fillStyle=c.c;rr(ctx,0,-bh/2,bl,bh,5);ctx.fill();
    ctx.fillStyle='rgba(0,0,0,0.26)';rr(ctx,0,bh*0.08,bl,bh*0.42,[0,0,5,5]);ctx.fill();
    ctx.fillStyle='rgba(255,255,255,0.10)';rr(ctx,2,-bh/2+1.5,bl-4,bh*0.16,2);ctx.fill();
    ctx.fillStyle=c.rodC;rr(ctx,bl-8,-rh/2,d-bl+10,rh,3.5);ctx.fill();
    ctx.fillStyle='rgba(0,0,0,0.22)';rr(ctx,bl-8,rh*0.08,d-bl+10,rh*0.42,2);ctx.fill();
    ctx.fillStyle=PAL.steelDark;circ(ctx,0,0,bh*0.72);ctx.fill();ctx.fillStyle=PAL.steelMid;circ(ctx,-2,-2,bh*0.34);ctx.fill();
    ctx.restore();
  }
  // stages in the pivot frame
  ctx.save();ctx.translate(P[0],P[1]);ctx.rotate(ang);
  for(let k=0;k<4;k++){
    const h=st[k].h,tip=k===0?st[0].len:st[0].len+k*ext,base_=k===0?0:tip-st[k].len,rad=Math.min(8,h*0.30);
    ctx.fillStyle=st[k].c;rr(ctx,base_,-h/2,tip-base_,h,rad);ctx.fill();
    ctx.save();rr(ctx,base_,-h/2,tip-base_,h,rad);ctx.clip();
    ctx.fillStyle=st[k].shade;ctx.fillRect(base_,h/2-h*L.boom.shadeFrac,tip-base_,h*L.boom.shadeFrac+1);
    ctx.fillStyle='rgba(255,255,255,0.20)';ctx.fillRect(base_,-h/2,tip-base_,Math.max(1.6,h*0.055));
    ctx.restore();
  }
  // 3 px steelDark hose line along the outer stage (visible top strip above the first inner stage)
  ctx.strokeStyle=PAL.steelDark;ctx.lineWidth=3;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(22,-st[0].h/2+2.8);ctx.lineTo(st[0].len-12,-st[0].h/2+2.8);ctx.stroke();
  // collars 14 px dark at each junction
  for(let k=0;k<3;k++){
    const tip=st[0].len+k*ext,ch=st[k].h+5;
    ctx.fillStyle=L.boom.collarC;rr(ctx,tip-7,-ch/2,14,ch,3.5);ctx.fill();
    ctx.fillStyle='rgba(255,255,255,0.10)';ctx.fillRect(tip-5.5,-ch/2+2,11,2.4);
    ctx.fillStyle='rgba(0,0,0,0.22)';ctx.fillRect(tip-5.5,ch/2-5,11,3);
  }
  // pivot bolt r 12 + cylinder attach pin
  ctx.fillStyle=PAL.steelDark;circ(ctx,0,0,15);ctx.fill();
  ctx.fillStyle=PAL.steelMid;circ(ctx,0,0,12);ctx.fill();
  ctx.fillStyle=PAL.metal;circ(ctx,-3.5,-3.5,4);ctx.fill();
  ctx.fillStyle=PAL.steelDark;circ(ctx,L.cyl.attach,0,7);ctx.fill();ctx.fillStyle=PAL.metal;circ(ctx,L.cyl.attach-1.5,-1.5,2.6);ctx.fill();
  ctx.restore();
  // hook at T, always vertical (drawn last: in front of the outer stage end)
  drawHook(ctx,T[0],T[1]);
}
function drawWheel(ctx,cx,cy,w,rot,sc=1){
  ctx.save();ctx.translate(cx,cy);ctx.scale(sc,sc);ctx.rotate(rot);
  ctx.fillStyle=PAL.tire;circ(ctx,0,0,w.r);ctx.fill();
  ctx.strokeStyle='#22444D';ctx.lineWidth=7;ctx.lineCap='round';
  for(let i=0;i<w.lugs;i++){const a=i*PI2/w.lugs;ctx.beginPath();ctx.moveTo(Math.cos(a)*(w.r-3),Math.sin(a)*(w.r-3));ctx.lineTo(Math.cos(a+0.17)*(w.r-13),Math.sin(a+0.17)*(w.r-13));ctx.stroke();}
  ctx.fillStyle=PAL.tireRim;circ(ctx,0,0,w.rimR);ctx.fill();
  ctx.save();circ(ctx,0,0,w.rimR);ctx.clip();
  ctx.fillStyle='#A99F88';circ(ctx,8,8,w.rimR+2);ctx.fill();
  ctx.fillStyle=PAL.tireRim;circ(ctx,-3,-3,w.rimR);ctx.fill();
  ctx.strokeStyle='rgba(18,48,58,0.32)';ctx.lineWidth=4.5;
  for(let i=0;i<4;i++){const a=i*PI2/4;seg(ctx,-Math.cos(a)*6,-Math.sin(a)*6,Math.cos(a)*w.rimR,Math.sin(a)*w.rimR);}
  ctx.restore();
  ctx.fillStyle=PAL.steelDark;circ(ctx,0,0,w.hubR);ctx.fill();
  ctx.fillStyle=PAL.tireRim;circ(ctx,0,0,w.hubR*0.42);ctx.fill();
  ctx.restore();
}
// scaled body (old local coords; ctx is scaled 1.5 about (lx,890) inside the bob/rock transform)
function drawLoaderBodyScaled(ctx,t,wt){
  const L=LOADER;
  // bumper
  ctx.fillStyle=L.bumper.c;rr(ctx,L.bumper.x,L.bumper.y,L.bumper.w,L.bumper.h,L.bumper.r);ctx.fill();
  ctx.fillStyle=L.bumper.shade;ctx.fillRect(L.bumper.x+16,L.bumper.y+4,8,L.bumper.h-8);
  // chassis
  const C=L.chassis;
  ctx.fillStyle=C.c;rr(ctx,C.x,C.y,C.w,C.h,C.r);ctx.fill();
  ctx.save();rr(ctx,C.x,C.y,C.w,C.h,C.r);ctx.clip();
  ctx.fillStyle=C.shade;ctx.fillRect(78,C.y,110,C.h);ctx.fillRect(C.x,C.y+C.h-16,C.w,16);
  ctx.fillStyle='rgba(255,255,255,0.16)';ctx.fillRect(C.x+6,C.y,C.w-12,3.5);
  ctx.fillStyle=rgba(C.shade,0.8);
  for(let i=0;i<3;i++){rr(ctx,104+i*15,C.y+34,9,12,3);ctx.fill();}
  ctx.restore();
  // nose (old round lamp removed; the new headlight is drawn in world px)
  const N=L.nose;
  ctx.fillStyle=N.c;poly(ctx,N.pts);ctx.fill();
  ctx.save();poly(ctx,N.pts);ctx.clip();
  ctx.fillStyle=N.shade;ctx.fillRect(140,-160,40,90);ctx.fillRect(80,-90,100,16);
  ctx.fillStyle='rgba(255,255,255,0.16)';ctx.beginPath();ctx.moveTo(85,-150);ctx.lineTo(172,-124);ctx.lineTo(172,-120);ctx.lineTo(85,-146);ctx.closePath();ctx.fill();
  ctx.restore();
  // hood
  const H=L.hood;
  ctx.fillStyle=H.c;rr(ctx,H.x,H.y,H.w,H.h,H.r);ctx.fill();
  ctx.save();rr(ctx,H.x,H.y,H.w,H.h,H.r);ctx.clip();
  ctx.fillStyle=H.shade;ctx.fillRect(H.x+H.w-22,H.y,30,H.h);ctx.fillRect(H.x,H.y+H.h-9,H.w,9);
  ctx.fillStyle='rgba(255,255,255,0.16)';ctx.fillRect(H.x+4,H.y,H.w-10,3.5);
  ctx.restore();
  // grille
  const G=H.grille;
  ctx.fillStyle=lerpHex(PAL.mustardShade,'#3A2608',0.35);rr(ctx,G[0],G[1],G[2],G[3],4);ctx.fill();
  ctx.fillStyle=rgba(PAL.mustard,0.72);
  for(let i=0;i<3;i++){rr(ctx,G[0]+4,G[1]+5+i*7,G[2]-8,3,1.5);ctx.fill();}
  // cab body (window is drawn unscaled afterwards)
  const K=L.cab;
  ctx.fillStyle=K.c;rr(ctx,K.x,K.y,K.w,K.h,K.r);ctx.fill();
  ctx.save();rr(ctx,K.x,K.y,K.w,K.h,K.r);ctx.clip();
  ctx.fillStyle=K.shade;ctx.fillRect(48,K.y,60,K.h);ctx.fillRect(K.x,K.y+K.h-16,K.w,16);
  ctx.fillStyle='rgba(255,255,255,0.14)';ctx.fillRect(K.x+6,K.y,K.w-12,3.5);
  ctx.fillStyle=rgba(K.shade,0.75);ctx.fillRect(K.x+22,K.y+30,3.5,K.h-52);
  ctx.restore();
  // roof lip
  const RL=K.roofLip;
  ctx.fillStyle=PAL.mustard;rr(ctx,RL[0],RL[1],RL[2],RL[3],5);ctx.fill();
  ctx.save();rr(ctx,RL[0],RL[1],RL[2],RL[3],5);ctx.clip();
  ctx.fillStyle=K.shade;ctx.fillRect(RL[0],RL[1]+RL[3]-4,RL[2],5);
  ctx.fillStyle='rgba(255,255,255,0.20)';ctx.fillRect(RL[0]+4,RL[1],RL[2]-8,2.5);
  ctx.restore();
  // beacon base + dome
  const Bc=L.beacon,bi=clamp(beaconI(t)*1.08);
  ctx.fillStyle=PAL.steelDark;rr(ctx,Bc.dx-Bc.baseW/2,Bc.dy,Bc.baseW,Bc.baseH,3);ctx.fill();
  ctx.fillStyle=lerpHex('#B0742A','#FFB040',bi);circ(ctx,Bc.dx,Bc.dy-3,Bc.domeR);ctx.fill();
  ctx.save();circ(ctx,Bc.dx,Bc.dy-3,Bc.domeR);ctx.clip();
  ctx.fillStyle='rgba(255,255,255,0.42)';ell(ctx,Bc.dx-3.5,Bc.dy-7.5,4.2,3.2,-0.5);ctx.fill();
  ctx.fillStyle='rgba(120,60,10,0.22)';circ(ctx,Bc.dx+5,Bc.dy+2,Bc.domeR);ctx.fill();
  ctx.restore();
}
// coordinates below are in the loader-local frame: x = dx, y = worldY − 890
const LY=v=>v-890;
function drawFenders(ctx){
  const F=LOADER.fender;
  ctx.strokeStyle=PAL.mustardShade;ctx.lineWidth=F.w;ctx.lineCap='round';ctx.lineJoin='round';
  for(const wx of [-172.5,157.5]){ctx.beginPath();ctx.arc(wx,LY(800),F.r,R2(F.a0),R2(F.a1));ctx.stroke();}
  ctx.strokeStyle='rgba(255,255,255,0.12)';ctx.lineWidth=2.4;
  for(const wx of [-172.5,157.5]){ctx.beginPath();ctx.arc(wx,LY(800),F.r+4.4,R2(232),R2(306));ctx.stroke();}
}
function snowCap(ctx,x0,x1,y){
  const w=x1-x0;
  ctx.fillStyle=PAL.creamBright;
  ctx.beginPath();ctx.moveTo(x0,y+3);
  ctx.quadraticCurveTo(x0+3,y-13,x0+w*0.24,y-13.5);
  ctx.quadraticCurveTo(x0+w*0.36,y-18,x0+w*0.50,y-14.5);
  ctx.quadraticCurveTo(x0+w*0.68,y-19,x0+w*0.80,y-14);
  ctx.quadraticCurveTo(x1-2,y-12,x1,y+3);
  ctx.closePath();ctx.fill();
  ctx.save();ctx.clip();
  ctx.fillStyle='#E4D6BC';ctx.fillRect(x0+w*0.72,y-22,w*0.4,28);
  ctx.fillStyle='rgba(255,255,255,0.32)';ctx.fillRect(x0,y-22,w*0.5,3.2);
  ctx.restore();
}
// touch-up 2: company gear logo on the rear engine cover (hood) — green gear only, transparent background (white keyed out,
// cropped to the gear circle), NO disc/plate. Sits between the grille (dx −258..−204), the exhaust (dx −255..−241) and the
// cab (dx −105), inside the same body transform as the hood → bobs and rocks with the body.
function drawLogo(ctx){
  const B=LOADER.logo,bx=B.dx,by=LY(B.y),s=B.size;
  if(!LOGO.ready)return;
  ctx.drawImage(LOGO.img,bx-s/2,by-s/2,s,s);
}
// world-px body details (name, logo, step, headlight, mirror, exhaust+puffs, door handle, roof snow)
function drawLoaderMarks(ctx,t,wt){
  const Y=LY;
  // name: PT Sans Narrow 700 26 px ink, centred dx −62, baseline y 689, maxW 232 (after fenders; clear of both fender arcs)
  drawName(ctx,TEXT.stLoader,LOADER.name.dx,Y(LOADER.name.y),'stName',TYPE.stName.maxW,PAL.ink);
  // green gear logo on the rear hood (dx −178..−130, y 606..654), rides with the body
  drawLogo(ctx);
  // step between wheels: two treads dx −50..+36 at y 796 and 832, h 9, with two 6 px uprights (steelDark)
  const st=LOADER.step;
  ctx.fillStyle=PAL.steelDark;
  rr(ctx,st.dx0+3,Y(st.y1),6,st.y2-st.y1+st.h,2);ctx.fill();
  rr(ctx,st.dx1-9,Y(st.y1),6,st.y2-st.y1+st.h,2);ctx.fill();
  for(const ty of [st.y1,st.y2]){
    ctx.fillStyle=PAL.steelMid;rr(ctx,st.dx0,Y(ty),st.dx1-st.dx0,st.h,3);ctx.fill();
    ctx.save();rr(ctx,st.dx0,Y(ty),st.dx1-st.dx0,st.h,3);ctx.clip();
    ctx.fillStyle=PAL.steelDark;ctx.fillRect(st.dx0,Y(ty+st.h)-3,st.dx1-st.dx0,3.2);
    ctx.fillStyle='rgba(255,255,255,0.16)';ctx.fillRect(st.dx0+3,Y(ty)+1.3,st.dx1-st.dx0-6,1.6);
    ctx.restore();
  }
  // headlight: ellipse dx +236, y 742, rx 12, ry 15, creamBright
  const hl=LOADER.light;
  ctx.fillStyle=PAL.steelDark;ell(ctx,hl.dx,Y(hl.y),hl.rx+3.4,hl.ry+3.4);ctx.fill();
  ctx.fillStyle=PAL.creamBright;ell(ctx,hl.dx,Y(hl.y),hl.rx,hl.ry);ctx.fill();
  ctx.save();ell(ctx,hl.dx,Y(hl.y),hl.rx,hl.ry);ctx.clip();
  ctx.fillStyle='rgba(224,169,59,0.50)';ell(ctx,hl.dx+5,Y(hl.y)+5,hl.rx,hl.ry);ctx.fill();ctx.restore();
  // mirror: 5 px arm dx +142 y 432 → dx +156; plate 16×44 r6 centred dx +162, y 440, steelDark
  ctx.strokeStyle=PAL.steelDark;ctx.lineWidth=5;ctx.lineCap='round';seg(ctx,142,Y(432),156,Y(432));
  ctx.fillStyle=PAL.steelDark;rr(ctx,162-8,Y(440)-22,16,44,6);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,0.12)';rr(ctx,162-5.5,Y(440)-18,7,17,3);ctx.fill();
  // exhaust: dx −248, w 14, y 540..598, steelDark; 3 soft puffs while lx moves
  ctx.fillStyle=PAL.steelDark;rr(ctx,-248-7,Y(540),14,58,5);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,0.11)';ctx.fillRect(-248-4.5,Y(540)+4,3.5,46);
  ctx.fillStyle=PAL.steelDark;rr(ctx,-248-10,Y(540)-4,20,9,3);ctx.fill();
  const mv=S(t,9.0,9.2)*(1-S(t,11.15,11.40));
  if(mv>0.01){
    for(let k=0;k<3;k++){
      const u=mod((t-9.0)*2.1+k/3,1);
      const px=-248+9*Math.sin(u*3.4+k*2.1), py=540-60*u-6, pr=8+12*u, pa=0.20*(1-u)*mv*Math.min(1,u*7);
      if(pa>0.003){ctx.fillStyle=`rgba(226,222,208,${pa})`;circ(ctx,px,Y(py),pr);ctx.fill();}
    }
  }
  // door handle: 30×7, r 3, dx −70, y 628, steelDark
  ctx.fillStyle=PAL.steelDark;rr(ctx,-70,Y(628),30,7,3);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,0.14)';ctx.fillRect(-67,Y(628)+1.4,24,1.6);
  // roof snow: two lumpy creamBright caps 14–16 px thick on the roof at y≈379 (dx −108..−4 and +40..+146)
  snowCap(ctx,-108,-4,Y(379));snowCap(ctx,40,146,Y(379));
}
// snow clump: 30×16 from (dx+150, 372) falling y=372+296u² (11.34–11.78), lands on the nose at y 668, squashes to 38×11, stays
function drawClump(ctx,t){
  const c=LOADER.clump,X=c.dx;
  const u=clamp((t-c.t0)/c.dur),fall=c.y0+(c.y1-c.y0)*u*u;
  const sq=S(t,c.t0+c.dur,c.t0+c.dur+0.12);
  const w=lerp(30,38,sq),h=lerp(16,11,sq);
  const rad=[h*0.55,h*0.55,h*0.42,h*0.42];
  ctx.fillStyle=PAL.creamBright;rr(ctx,X-w/2,LY(fall)-h,w,h,rad);ctx.fill();
  ctx.save();rr(ctx,X-w/2,LY(fall)-h,w,h,rad);ctx.clip();
  ctx.fillStyle='#E1D3B9';ctx.fillRect(X+w*0.14,LY(fall)-h,w,h);
  ctx.fillStyle='rgba(255,255,255,0.35)';ctx.fillRect(X-w/2,LY(fall)-h,w,h*0.3);
  ctx.restore();
}

// E. Sasha: world k=0.92, FK right arm (angles in degrees: 0 = right, positive = down), no IK, no wave
const SASHA={
  k:0.92,headX:10,headY:501,shY:560,shLX:-30,shRX:50,uArm:50,fArm:48,armW:22,handR:12,
  poses:{LEVER:[70,-60],HAT:[-50,-132],BELOW:[85,60],MUG:[25,-95],TOAST:[-5,-98]},
  seq:[[0,18.20,'LEVER','LEVER'],[18.20,18.60,'LEVER','HAT'],[18.60,18.95,'HAT','HAT'],[18.95,19.30,'HAT','LEVER'],
    [19.30,20.30,'LEVER','LEVER'],[20.30,20.55,'LEVER','BELOW'],[20.55,21.00,'BELOW','MUG'],[21.00,27.15,'MUG','MUG'],
    [27.15,27.45,'MUG','TOAST'],[27.45,30.00,'TOAST','TOAST']]};
function sashaArm(t){
  let seg=SASHA.seq[0];
  for(const s of SASHA.seq){if(t>=s[0])seg=s;}
  const a=SASHA.poses[seg[2]],b=SASHA.poses[seg[3]];
  const u=seg[0]===seg[1]?1:Q(t,seg[0],seg[1]);
  return [lerp(a[0],b[0],u),lerp(a[1],b[1],u)];
}
function sashaState(t){
  let x='smile',g=[1,0],head=0,tongue=0,tilt=0;
  if(t<12.70){                                   // 9.00–18.20 LEVER: smile, gaze [1,0]; one nod of 8° at 11.55–12.05
    if(t>=11.55&&t<=12.05)head=8*Math.sin(PI*(t-11.55)/0.50);
  }else if(t<17.90){                             // 12.70–17.90 LEVER: focus; from 13.20 head −14°, gaze [1,−0.8], tongue tip
    x='focus';const a=S(t,12.85,13.25);head=-14*a;g=[1,-0.8*a];
    tongue=S(t,13.20,13.42)*(1-S(t,17.74,17.90));
  }else if(t<18.20){                             // 17.90 delighted, tongue gone
    x='delighted';g=[0,0];
  }else if(t<18.60){                             // to HAT: glad; hat tilts 6° when touched
    x='glad';const e=S(t,18.10,18.30);g=[0.8*e,-0.3*e];tilt=6*S(t,18.38,18.60);
  }else if(t<18.95){                             // hold HAT
    x='glad';g=[0.8,-0.3];tilt=6*(1-S(t,18.80,18.95));
  }else if(t<19.30){                             // to LEVER: glad, gaze [0.6,0]
    x='glad';const e=S(t,18.95,19.25);g=[lerp(0.8,0.6,e),lerp(-0.3,0,e)];tilt=6*(1-S(t,18.80,18.95));
  }else if(t<20.30){                             // LEVER: glad -> gaze [0,0]
    x='glad';const e=1-S(t,19.30,19.95);g=[0.6*e,0];
  }else if(t<27.15){                             // 20.30–20.55 BELOW, 20.55–21.00 MUG, then hold MUG: glad, gaze [0,0]
    x='glad';g=[0,0];
  }else{                                         // 27.15–27.45 to TOAST, hold to the end: delighted
    x='delighted';g=[0,0];
  }
  return {x,g,head,tongue,tilt};
}
// drawSashaBust: runs inside the cab-window clip; ctx origin = (lx, 890+bob) with rock; local y = worldY − 890
function drawSashaBust(ctx,t,wt){
  const Y=LY,K=SASHA.k,P=CAST.sasha;
  const st=sashaState(t),ang=sashaArm(t),br=1.5*Math.sin(PI2*IDLE.breathHz*t+IDLE.phase.sasha);
  const cx=SASHA.headX,cy=Y(SASHA.headY),shY=Y(SASHA.shY);
  ctx.save();ctx.translate(0,br);
  ctx.lineCap='round';ctx.lineJoin='round';
  // left arm hangs below the sill (window clip cuts it at y 600)
  ctx.strokeStyle=P.top;ctx.lineWidth=22;ctx.beginPath();ctx.moveTo(-30,shY+2);ctx.lineTo(-34,shY+76);ctx.stroke();
  ctx.strokeStyle=P.top2;ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(-22,shY+10);ctx.lineTo(-26,shY+74);ctx.stroke();
  // winter jacket bust
  ctx.beginPath();
  ctx.moveTo(-46,Y(646));ctx.lineTo(-42,shY+20);
  ctx.quadraticCurveTo(-40,shY-2,-28,shY-8);ctx.lineTo(8,shY-12);ctx.lineTo(32,shY-12);
  ctx.lineTo(50,shY-8);ctx.quadraticCurveTo(62,shY-2,64,shY+22);ctx.lineTo(68,Y(646));ctx.closePath();
  ctx.fillStyle=P.top;ctx.fill();
  ctx.save();ctx.clip();
  ctx.fillStyle=P.top2;ctx.fillRect(27,shY-16,50,100);
  ctx.fillStyle='rgba(255,255,255,0.07)';ctx.fillRect(-50,shY-14,140,4.5);
  ctx.fillStyle='rgba(8,20,26,0.30)';ctx.fillRect(-1,shY-14,3,100);
  if(wt>0.004){ctx.fillStyle=`rgba(255,214,130,${0.22*wt})`;ctx.fillRect(44,shY-14,30,100);}
  ctx.restore();
  // neck (behind the collar), then collar
  ctx.fillStyle=P.skin;rr(ctx,cx-12,Y(528),24,38,8);ctx.fill();
  ctx.save();rr(ctx,cx-12,Y(528),24,38,8);ctx.clip();ctx.fillStyle=shadeC(P.skin,0.16);ctx.fillRect(cx+2,Y(528),12,38);ctx.restore();
  ctx.fillStyle=P.top2;rr(ctx,-21,shY-21,50,23,11);ctx.fill();
  ctx.fillStyle=P.top;rr(ctx,-15,shY-21,41,14,7);ctx.fill();
  // head (k=0.92 world px); hat tilts with the head when touched
  ctx.save();ctx.translate(cx,cy);ctx.rotate(R2(st.head+st.tilt));ctx.scale(K,K);
  drawHead(ctx,'sasha',P,t,{x:st.x,g:st.g,tongue:st.tongue},wt);
  ctx.restore();
  // control lever: 6 px steelDark (dx+96,600)→(dx+91,568), burgundy knob r 7, drawn before the hand
  ctx.strokeStyle=PAL.steelDark;ctx.lineWidth=6;ctx.lineCap='round';seg(ctx,96,Y(600),91,Y(568));
  ctx.strokeStyle=PAL.steelMid;ctx.lineWidth=2;seg(ctx,94.4,Y(600),89.4,Y(568));
  ctx.fillStyle=PAL.burgundy;circ(ctx,91,Y(568),7);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,0.18)';circ(ctx,89,Y(566),2.4);ctx.fill();
  ctx.fillStyle=PAL.burgundyShade;ctx.beginPath();ctx.arc(91,Y(568),7,0.25,PI*0.9);ctx.lineTo(91,Y(568));ctx.closePath();ctx.fill();
  // right arm: forward kinematics only — shoulder (dx+50, y 560), upper 50, forearm 48, stroke 22, hand r 12 + thumb
  const u=R2(ang[0]),f=R2(ang[1]);
  const sh=[SASHA.shRX,shY],el=[sh[0]+SASHA.uArm*Math.cos(u),sh[1]+SASHA.uArm*Math.sin(u)],hd=[el[0]+SASHA.fArm*Math.cos(f),el[1]+SASHA.fArm*Math.sin(f)];
  ctx.strokeStyle=P.top;ctx.lineWidth=SASHA.armW;ctx.lineJoin='round';ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(sh[0],sh[1]);ctx.lineTo(el[0],el[1]);ctx.lineTo(hd[0],hd[1]);ctx.stroke();
  ctx.strokeStyle=P.top2;ctx.lineWidth=5;
  ctx.beginPath();ctx.moveTo(sh[0]+5,sh[1]+6);ctx.lineTo(el[0]+5,el[1]+6);ctx.lineTo(hd[0]+5,hd[1]+6);ctx.stroke();
  // soft upper-edge highlight so the dark sleeve reads against the glass
  ctx.strokeStyle='rgba(150,190,196,0.22)';ctx.lineWidth=2.2;
  ctx.beginPath();ctx.moveTo(sh[0]-5,sh[1]-7);ctx.lineTo(el[0]-5,el[1]-7);ctx.lineTo(hd[0]-5,hd[1]-7);ctx.stroke();
  const hs=shadeC(P.skin,0.16);
  ctx.fillStyle=P.skin;circ(ctx,hd[0],hd[1],12);ctx.fill();
  ctx.save();circ(ctx,hd[0],hd[1],12);ctx.clip();ctx.fillStyle=hs;circ(ctx,hd[0]+4,hd[1]+4,12);ctx.fill();ctx.fillStyle=P.skin;circ(ctx,hd[0]-1.6,hd[1]-1.6,10.2);ctx.fill();ctx.restore();
  const ta=f-1.12,tx=hd[0]+Math.cos(ta)*9,ty=hd[1]+Math.sin(ta)*9;
  ctx.fillStyle=P.skin;ell(ctx,tx,ty,6.2,4.4,ta);ctx.fill();
  ctx.fillStyle=hs;ell(ctx,tx+1.6,ty+1.6,3.4,2.2,ta);ctx.fill();
  // cream mug in the hand: rises with the hand from below the sill (20.55–21.00), held through TOAST
  if(t>=20.55){const pop=S(t,20.55,20.75);drawHeldMug(ctx,hd[0]+2,hd[1],'#F6E9D2',t,pop,1,0.92);}
  ctx.restore();
}
function drawCabWindow(ctx,t,wt){
  const w=LOADER.win,K=LOADER.cab,Y=LY;
  const x0=w.dx0,y0=Y(w.y0),ww=w.dx1-w.dx0,wh=w.y1-w.y0,r=w.r;
  ctx.save();
  rr(ctx,x0,y0,ww,wh,r);ctx.fillStyle=lerpHex(K.winBg,K.winWarm,wt);ctx.fill();ctx.clip();
  drawSashaBust(ctx,t,wt);
  ctx.fillStyle=K.glassGlare;
  ctx.beginPath();ctx.moveTo(x0+28,y0);ctx.lineTo(x0+56,y0);ctx.lineTo(x0+12,y0+wh+10);ctx.lineTo(x0-16,y0+wh+10);ctx.closePath();ctx.fill();
  ctx.beginPath();ctx.moveTo(x0+68,y0);ctx.lineTo(x0+78,y0);ctx.lineTo(x0+34,y0+wh+10);ctx.lineTo(x0+24,y0+wh+10);ctx.closePath();ctx.fill();
  ctx.restore();
  ctx.strokeStyle=K.shade;ctx.lineWidth=5;rr(ctx,x0,y0,ww,wh,r);ctx.stroke();
  ctx.strokeStyle='rgba(255,255,255,0.10)';ctx.lineWidth=1.6;rr(ctx,x0+3,y0+3,ww-6,wh-6,r-3);ctx.stroke();
}
function drawLoader(ctx,t,wt){
  const lx=loaderX(t),bob=loaderBob(t),rock=loaderRock(t),SC=LOADER.scale;
  drawBoom(ctx,t,lx,bob);
  const withBody=fn=>{ctx.save();ctx.translate(lx,LOADER.floorY+bob);ctx.translate(0,-90);ctx.rotate(R2(rock));ctx.translate(0,90);fn();ctx.restore();};
  // scaled body + fenders
  withBody(()=>{ctx.save();ctx.scale(SC,SC);drawLoaderBodyScaled(ctx,t,wt);ctx.restore();drawFenders(ctx);});
  // chunky rotating wheels (not affected by the stop rock)
  for(const w of LOADER.wheels)drawWheel(ctx,lx+w.dx*SC,LOADER.floorY+w.dy*SC,w,wheelRot(t),SC);
  // name, step, headlight, mirror, exhaust + puffs, door handle, roof snow → cab window + Sasha → snow clump
  withBody(()=>{drawLoaderMarks(ctx,t,wt);drawCabWindow(ctx,t,wt);drawClump(ctx,t);});
}

// ───────────────────────────── 12. CHARACTERS: MOTION, IK, FACES, WARDROBE ─────────────────────────────
function moveX(id,t){
  const segs=MOVE_X[id];let x=segs[0][2];
  for(const seg of segs){
    const t0=seg[0],t1=seg[1],x0=seg[2],x1=seg[3];
    if(t<=t0)break;
    if(t>=t1){x=x1;continue;}
    x=lerp(x0,x1,S(t,t0,t1));break;
  }
  return x;
}
// C. Zhenya stays on the top step (818) until 4.30, then lerps to the floor over 4.30–5.05
function zhenyaFootY(t){
  if(t<0.50)return 890;
  if(t<1.25)return lerp(890,818,S(t,0.50,1.25));
  if(t<4.30)return 818;
  if(t<5.05)return lerp(818,890,S(t,4.30,5.05));
  return 890;
}
function feetY(id,t){return id==='zhenya'?zhenyaFootY(t):890;}
function breathEnv(t){ return 1-S(t,17.45,17.57)*(1-S(t,17.90,18.02)); }
function poseAt(id,t){
  const rows=POSES[id];
  const conv=v=>{
    if(!v)return null;
    if(v[0]==='w'){const P=CAST[id];return [(v[1]-moveX(id,t))/P.k,(v[2]-feetY(id,t))/P.k];}
    return [v[0],v[1]];
  };
  let st=null;
  for(const r of rows){
    if(r.t>t)break;
    if(!st){
      const L=conv(r.L),R=conv(r.R);
      st={lean:r.lean||0,head:r.head||0,cr:r.cr||0,x:r.x||'neutral',g:(r.g||[0,0]).slice(),L:L||[0,0],R:R||[0,0]};
      continue;
    }
    const u=r.d>0?Q(t,r.t,r.t+r.d):1;
    if('lean' in r)st.lean=lerp(st.lean,r.lean,u);
    if('head' in r)st.head=lerp(st.head,r.head,u);
    if('cr' in r)st.cr=lerp(st.cr,r.cr,u);
    if('g' in r){st.g[0]=lerp(st.g[0],r.g[0],u);st.g[1]=lerp(st.g[1],r.g[1],u);}
    if('L' in r){const q=conv(r.L);st.L=[lerp(st.L[0],q[0],u),lerp(st.L[1],q[1],u)];}
    if('R' in r){const q=conv(r.R);st.R=[lerp(st.R[0],q[0],u),lerp(st.R[1],q[1],u)];}
    if('x' in r&&u>=0.5)st.x=r.x;
  }
  if(!st){
    const r=rows[0],L=conv(r.L),R=conv(r.R);
    st={lean:r.lean||0,head:r.head||0,cr:r.cr||0,x:r.x||'neutral',g:(r.g||[0,0]).slice(),L:L||[0,0],R:R||[0,0]};
  }
  return st;
}
function getState(id,t){
  const st=poseAt(id,t);
  // staggered Beat-3 head tracking (dasha 0, igor .06, olya .12, zhenya .18)
  const dl=HEAD_DELAY[id]||0;
  if(dl>0){
    const env=S(t,13.20,13.45)*(1-S(t,17.70,18.00));
    if(env>0.001){const sd=poseAt(id,t-dl);st.head=lerp(st.head,sd.head,env);}
  }
  return st;
}
// TALK rows: sp===id, or sp==='all' (L07 cheer opens all five mouths, each with its own phase)
function talkOpen(id,t){
  let best=0;
  for(const e of TALK){
    const sp=e[0],a=e[1],b=e[2];
    if(sp!==id&&sp!=='all')continue;
    if(t<a||t>b)continue;
    const env=S(t,a,a+0.06)*(1-S(t,b-0.07,b));
    const syl=0.50+0.32*Math.sin(PI2*5.8*(t-a)+IDLE.phase[id])+0.18*Math.sin(PI2*9.3*(t-a)+1.4);
    best=Math.max(best,clamp(env*syl,0,1)*9.5);
  }
  return best;
}
function blinkK(id,t){
  for(const bt of BLINK.times[id]){const d=Math.abs(t-bt);if(d<0.065)return 0.12+0.88*(d/0.065);}
  return 1;
}
function ik2(sx,sy,tx,ty,l1,l2,sign){
  let dx=tx-sx,dy=ty-sy,d=Math.hypot(dx,dy);
  const dmax=l1+l2-1,dmin=12;
  if(d>dmax){dx*=dmax/d;dy*=dmax/d;d=dmax;}
  if(d<dmin){if(d<0.001){dx=dmin;dy=0;}else{dx*=dmin/d;dy*=dmin/d;}d=dmin;}
  const cosA=(l1*l1+d*d-l2*l2)/(2*l1*d);
  const A=Math.acos(clamp(cosA,-1,1)),base=Math.atan2(dy,dx),ea=base+sign*A;
  return {ex:sx+Math.cos(ea)*l1,ey:sy+Math.sin(ea)*l1,hx:sx+dx,hy:sy+dy};
}
function solveArm(sx,sy,tx,ty,l1,l2,headC){
  const a=ik2(sx,sy,tx,ty,l1,l2,1),b=ik2(sx,sy,tx,ty,l1,l2,-1);
  const da=Math.hypot(a.ex-headC[0],a.ey-headC[1]),db=Math.hypot(b.ex-headC[0],b.ey-headC[1]);
  return da>db?a:b;
}
function rot2rel(x,y,deg,about){const c=Math.cos(R2(deg)),s=Math.sin(R2(deg)),dx=x-about[0],dy=y-about[1];return[about[0]+dx*c-dy*s,about[1]+dx*s+dy*c];}
function capsuleAdd(ctx,x0,y0,x1,y1,w){
  const r=w/2,dx=x1-x0,dy=y1-y0,L=Math.hypot(dx,dy)||0.001,ux=dx/L,uy=dy/L,nx=-uy,ny=ux,a=Math.atan2(ny,nx);
  ctx.moveTo(x0+nx*r,y0+ny*r);
  ctx.lineTo(x1+nx*r,y1+ny*r);
  ctx.arc(x1,y1,r,a,a-Math.PI,true);
  ctx.lineTo(x0-nx*r,y0-ny*r);
  ctx.arc(x0,y0,r,a-Math.PI,a-PI2,true);
  ctx.closePath();
}
function shadeStrip(ctx,x0,y0,x1,y1,w){
  const dx=0.86,dy=0.5;
  ctx.beginPath();
  ctx.moveTo(x0+dx*w*0.10,y0+dy*w*0.10);ctx.lineTo(x1+dx*w*0.10,y1+dy*w*0.10);
  ctx.lineTo(x1+dx*w*0.56,y1+dy*w*0.56);ctx.lineTo(x0+dx*w*0.56,y0+dy*w*0.56);ctx.closePath();ctx.fill();
}
function drawArm(ctx,id,side,st,g,t,wt){
  const P=CAST[id],skin=P.skin;
  const s=side==='L'?g.sL:g.sR,T=side==='L'?g.TL:g.TR;
  const ik=solveArm(s[0],s[1],T[0],T[1],RIG.uArm,RIG.fArm,g.headC);
  const sleeve=(id==='dasha')?P.under:P.top;
  const sleeveSh=(id==='dasha')?shadeC(P.under,0.16):P.top2;
  ctx.beginPath();
  capsuleAdd(ctx,s[0],s[1],ik.ex,ik.ey,STROKE.arm);
  capsuleAdd(ctx,ik.ex,ik.ey,ik.hx,ik.hy,STROKE.arm);
  ctx.fillStyle=sleeve;ctx.fill();
  ctx.save();ctx.clip();
  ctx.fillStyle=sleeveSh;
  shadeStrip(ctx,s[0],s[1],ik.ex,ik.ey,STROKE.arm);
  shadeStrip(ctx,ik.ex,ik.ey,ik.hx,ik.hy,STROKE.arm);
  const fdx=ik.hx-ik.ex,fdy=ik.hy-ik.ey,fl=Math.hypot(fdx,fdy)||1,fux=fdx/fl,fuy=fdy/fl;
  ctx.strokeStyle=sleeveSh;ctx.lineWidth=STROKE.arm+2;ctx.lineCap='butt';
  ctx.beginPath();ctx.moveTo(ik.hx-fux*13,ik.hy-fuy*13);ctx.lineTo(ik.hx-fux*3,ik.hy-fuy*3);ctx.stroke();
  if(wt>0.004&&side==='R'){ctx.fillStyle=`rgba(255,214,130,${0.20*wt})`;ctx.fillRect(s[0]+6,s[1],12,ik.ey-s[1]);}
  ctx.restore();
  ctx.lineCap='round';
  const hs=shadeC(skin,0.16);
  ctx.fillStyle=skin;circ(ctx,ik.hx,ik.hy,RIG.handR);ctx.fill();
  ctx.save();circ(ctx,ik.hx,ik.hy,RIG.handR);ctx.clip();ctx.fillStyle=hs;circ(ctx,ik.hx+5,ik.hy+4.5,RIG.handR);ctx.fill();ctx.fillStyle=skin;circ(ctx,ik.hx-1.5,ik.hy-1.5,RIG.handR*0.86);ctx.fill();ctx.restore();
  return {hx:ik.hx,hy:ik.hy,ex:ik.ex,ey:ik.ey};
}
function hairCapPath(ctx,variant){
  ctx.beginPath();
  if(variant==='arch'){
    ctx.moveTo(-47,-8);ctx.quadraticCurveTo(-46,-48,0,-52);ctx.quadraticCurveTo(46,-48,47,-8);
    ctx.quadraticCurveTo(34,-27,8,-25);ctx.quadraticCurveTo(-8,-20,-22,-25);ctx.quadraticCurveTo(-36,-25,-47,-8);
  }else if(variant==='neat'){
    ctx.moveTo(-46,-9);ctx.quadraticCurveTo(-45,-47,0,-51);ctx.quadraticCurveTo(45,-47,46,-9);
    ctx.quadraticCurveTo(34,-23,4,-23);ctx.lineTo(-14,-23);ctx.quadraticCurveTo(-34,-22,-46,-9);
  }else{
    ctx.moveTo(-47,-40);ctx.lineTo(47,-40);ctx.lineTo(47,-13);
    ctx.quadraticCurveTo(34,-6,20,-15);ctx.quadraticCurveTo(6,-5,-8,-15);ctx.quadraticCurveTo(-24,-6,-38,-15);ctx.quadraticCurveTo(-43,-11,-47,-13);
  }
  ctx.closePath();
}
function drawHead(ctx,id,P,t,st,wt){
  const skin=P.skin,skinSh=shadeC(skin,0.18),hair=P.hair,hairSh=shadeC(hair,0.22);
  const expr=EXPR[st.x]||EXPR.neutral;
  const rx=RIG.headRx,ry=RIG.headRy;
  ctx.fillStyle=skinSh;ell(ctx,-FACE.ear[0],FACE.ear[1],FACE.ear[2],FACE.ear[3]);ctx.fill();ell(ctx,FACE.ear[0],FACE.ear[1],FACE.ear[2],FACE.ear[3]);ctx.fill();
  if(id==='olya'){ctx.fillStyle=hair;circ(ctx,14,-52,18);ctx.fill();ctx.save();circ(ctx,14,-52,18);ctx.clip();ctx.fillStyle=hairSh;circ(ctx,26,-44,17);ctx.fill();ctx.restore();}
  if(id==='dasha'||id==='sasha'){ctx.fillStyle=hair;ell(ctx,-38,-4,10,15,-0.2);ctx.fill();ell(ctx,38,-4,10,15,0.2);ctx.fill();}
  ctx.fillStyle=skin;ell(ctx,0,0,rx,ry);ctx.fill();
  ctx.save();ell(ctx,0,0,rx,ry);ctx.clip();
  ctx.fillStyle=skinSh;ell(ctx,20,7,30,44);ctx.fill();
  ctx.fillStyle=skin;ell(ctx,-10,0,34,46);ctx.fill();
  if(wt>0.004){ctx.fillStyle=`rgba(255,214,130,${0.13*wt})`;ctx.fillRect(14,-50,32,100);}
  ctx.restore();
  if(id==='zhenya'){
    ctx.save();ell(ctx,0,0,rx,ry);ctx.clip();ctx.fillStyle=hair;hairCapPath(ctx,'arch');ctx.fill();ctx.restore();
    const tufts=[[-31,-33,19,13,-0.55],[-11,-45,21,13,-0.18],[12,-43,20,12,0.28],[31,-31,16,12,0.72]];
    for(const tf of tufts){ctx.fillStyle=hair;ell(ctx,tf[0],tf[1],tf[2],tf[3],tf[4]);ctx.fill();}
    ctx.fillStyle=hairSh;ell(ctx,16,-39,9,5,0.3);ctx.fill();ell(ctx,33,-28,7,4.5,0.7);ctx.fill();
  }else if(id==='olya'){
    ctx.save();ell(ctx,0,0,rx,ry);ctx.clip();ctx.fillStyle=hair;hairCapPath(ctx,'arch');ctx.fill();
    ctx.fillStyle=hairSh;ctx.beginPath();ctx.moveTo(10,-52);ctx.quadraticCurveTo(30,-42,47,-10);ctx.lineTo(47,-4);ctx.quadraticCurveTo(26,-26,6,-30);ctx.closePath();ctx.fill();
    ctx.restore();
  }else if(id==='igor'){
    ctx.save();ell(ctx,0,0,rx,ry);ctx.clip();ctx.fillStyle=hair;hairCapPath(ctx,'neat');ctx.fill();ctx.restore();
    ctx.fillStyle=hair;ctx.beginPath();ctx.moveTo(-20,-48);ctx.quadraticCurveTo(-2,-42,14,-46);ctx.quadraticCurveTo(2,-36,-20,-38);ctx.closePath();ctx.fill();
  }else if(id==='dasha'||id==='sasha'){
    // touch-up: hair bangs now, beanie AFTER the eyebrows/mouth (see end of drawHead) so brows never draw on the hat
    ctx.save();ell(ctx,0,0,rx,ry);ctx.clip();ctx.fillStyle=hair;hairCapPath(ctx,'bangs');ctx.fill();ctx.restore();
  }
  const gx=clamp(st.g[0],-1,1)*FACE.gazePx[0],gy=clamp(st.g[1],-1,1)*FACE.gazePx[1];
  ctx.fillStyle=rgba(PAL.cheek,FACE.cheek[3]*1.55);
  circ(ctx,-FACE.cheek[0],FACE.cheek[1],FACE.cheek[2]);ctx.fill();circ(ctx,FACE.cheek[0],FACE.cheek[1],FACE.cheek[2]);ctx.fill();
  ctx.fillStyle=skinSh;circ(ctx,FACE.nose[0],FACE.nose[1],FACE.nose[2]);ctx.fill();
  const bl=blinkK(id,t),eyeK=Math.max(0.12,expr.eye*bl);
  for(const sgn of [-1,1]){
    const ex=sgn*FACE.eyeX+gx,ey=FACE.eyeY+gy;
    if(eyeK<0.2){
      ctx.strokeStyle=PAL.ink;ctx.lineWidth=3;ctx.lineCap='round';ctx.beginPath();ctx.arc(ex,ey+2.5,5.4,Math.PI*1.12,Math.PI*1.88);ctx.stroke();
    }else{
      ctx.fillStyle=PAL.ink;ell(ctx,ex,ey,FACE.eyeRx,FACE.eyeRy*eyeK);ctx.fill();
      if(eyeK>0.45){ctx.fillStyle='rgba(255,255,255,0.62)';circ(ctx,ex-1.4,ey-FACE.eyeRy*eyeK*0.32,1.55);ctx.fill();}
    }
  }
  if(id==='olya'){
    ctx.strokeStyle='#1B3B44';ctx.lineWidth=STROKE.glasses;ctx.lineCap='round';
    circ(ctx,-FACE.eyeX,FACE.eyeY,12.5);ctx.stroke();circ(ctx,FACE.eyeX,FACE.eyeY,12.5);ctx.stroke();
    ctx.beginPath();ctx.moveTo(-3.5,FACE.eyeY-1.5);ctx.quadraticCurveTo(0,FACE.eyeY-5,3.5,FACE.eyeY-1.5);ctx.stroke();
    seg(ctx,-FACE.eyeX-12.5,FACE.eyeY-2,-FACE.ear[0]+1,FACE.eyeY-3);seg(ctx,FACE.eyeX+12.5,FACE.eyeY-2,FACE.ear[0]-1,FACE.eyeY-3);
  }
  const talk=talkOpen(id,t),mo=expr.mo||0;
  const browCol=shadeC(hair,0.3);
  ctx.strokeStyle=browCol;ctx.lineWidth=STROKE.brow;ctx.lineCap='round';
  for(const sgn of [-1,1]){
    let by=FACE.browY+expr.by-2.4*(talk/9.5);
    if(expr.oneBrow&&sgn===1)by+=expr.oneBrow;
    ctx.save();ctx.translate(sgn*FACE.eyeX,by);ctx.rotate(R2(sgn*expr.br));seg(ctx,-FACE.browL/2,0,FACE.browL/2,0);ctx.restore();
  }
  if(mo>0.5||talk>0.8){
    // open mouth: expression opening + talk opening; wide happy faces (mc>=6) use a smile-bowl
    const open=mo+talk*0.85;
    const orx=(mo>0.5?0.98:0.82)*expr.mw*(1-0.10*clamp(talk/9.5,0,1))+talk*0.05;
    const ory=Math.max(2.6,open*0.72+2.2),my=FACE.mouthY+expr.mc*0.28;
    const bowl=mo>0.5&&expr.mc>=6;
    const mpath=()=>{
      ctx.beginPath();
      if(bowl){
        const c=0.38*ory;
        ctx.moveTo(-orx,-c);
        ctx.quadraticCurveTo(0,-c-0.5*ory,orx,-c);
        ctx.bezierCurveTo(orx*1.06,ory*0.5,orx*0.6,ory*0.98,0,ory*0.98);
        ctx.bezierCurveTo(-orx*0.6,ory*0.98,-orx*1.06,ory*0.5,-orx,-c);
        ctx.closePath();
      }else ctx.ellipse(0,0,orx,ory,0,0,PI2);
    };
    ctx.save();ctx.translate(0,my);
    ctx.fillStyle=PAL.ink;mpath();ctx.fill();
    if(open>4.2){
      ctx.save();mpath();ctx.clip();
      ctx.fillStyle=PAL.tongue;ell(ctx,0,ory*(bowl?0.46:0.66),orx*0.62,ory*(bowl?0.6:0.56));ctx.fill();
      if(bowl){ctx.fillStyle='rgba(255,243,218,0.94)';rr(ctx,-orx*0.52,-ory*0.62,orx*1.04,ory*0.30,2.5);ctx.fill();}
      ctx.restore();
    }
    ctx.restore();
  }else{
    ctx.strokeStyle='#3A1C1E';ctx.lineWidth=STROKE.mouth;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(-expr.mw,FACE.mouthY-expr.mc*0.25);ctx.quadraticCurveTo(0,FACE.mouthY+expr.mc*1.5,expr.mw,FACE.mouthY-expr.mc*0.25);ctx.stroke();
  }
  // E. Sasha tongue tip: coral 7×5 px at the right mouth corner while he works (13.20–17.90)
  if(id==='sasha'&&st.tongue>0.01){
    const tx=expr.mw*0.90+2.4,ty=FACE.mouthY+3.8,k=st.tongue;
    ctx.fillStyle=PAL.tongue;ell(ctx,tx,ty,3.5*k,2.5*k,0.30);ctx.fill();
    ctx.fillStyle='rgba(150,64,56,0.55)';ell(ctx,tx+0.3,ty+0.9,1.7*k,1.0*k,0.30);ctx.fill();
  }
  // touch-up: beanie drawn last (after eyes/brows/mouth) — eyebrows are covered by the cuff, never painted over the hat
  if(id==='dasha')drawBeanie(ctx,P.acc,'#CC6A20',P.under,9);
  else if(id==='sasha')drawBeanie(ctx,'#9E2F3C','#7A2230',P.acc2,10);
}
function drawBeanie(ctx,domeC,domeSh,cuffC,pomR){
  const cuffSh='#D2C2A4';
  ctx.fillStyle=domeC;ctx.beginPath();ctx.ellipse(0,-22,46,36,0,Math.PI,0,false);ctx.closePath();ctx.fill();
  ctx.save();ctx.beginPath();ctx.ellipse(0,-22,46,36,0,Math.PI,0,false);ctx.closePath();ctx.clip();
  ctx.fillStyle=domeSh;ctx.fillRect(14,-64,40,50);ctx.restore();
  ctx.fillStyle=cuffC;rr(ctx,-47,-29,94,18,8);ctx.fill();
  ctx.save();rr(ctx,-47,-29,94,18,8);ctx.clip();
  ctx.fillStyle=cuffSh;ctx.fillRect(22,-30,28,20);ctx.fillRect(-48,-15,96,5);
  ctx.strokeStyle='rgba(90,70,40,0.22)';ctx.lineWidth=2.4;
  for(let i=0;i<11;i++){const x=-40+i*8;seg(ctx,x,-28,x,-12);}
  ctx.restore();
  ctx.fillStyle=cuffC;circ(ctx,0,-62,pomR);ctx.fill();
  ctx.save();circ(ctx,0,-62,pomR);ctx.clip();ctx.fillStyle=cuffSh;circ(ctx,3.5,-62+3.5,pomR);ctx.fill();ctx.fillStyle=cuffC;circ(ctx,-1.5,-63.5,pomR*0.86);ctx.fill();ctx.restore();
}
function drawTorso(ctx,id,P,st,br,t,wt){
  const hipY=RIG.hipY+st.cr,ty0=RIG.shY-10+br,ty1=hipY+14;
  const hwT=46,hwB=42,rad=17;
  const path=()=>{ctx.beginPath();ctx.moveTo(-hwT+rad,ty0);ctx.lineTo(hwT-rad,ty0);ctx.quadraticCurveTo(hwT,ty0,hwT-2,ty0+rad);
    ctx.lineTo(hwB,ty1-rad);ctx.quadraticCurveTo(hwB,ty1,hwB-rad,ty1);ctx.lineTo(-hwB+rad,ty1);ctx.quadraticCurveTo(-hwB,ty1,-hwB,ty1-rad);
    ctx.lineTo(-hwT+2,ty0+rad);ctx.quadraticCurveTo(-hwT,ty0,-hwT+rad,ty0);ctx.closePath();};
  ctx.fillStyle=P.top;path();ctx.fill();
  ctx.save();path();ctx.clip();
  ctx.fillStyle=P.top2;ctx.fillRect(20,ty0-4,40,ty1-ty0+10);
  if(id==='zhenya'){
    ctx.fillStyle=P.top2;ctx.fillRect(-50,ty1-13,100,16);
    ctx.fillStyle='rgba(255,255,255,0.10)';
    for(let i=0;i<7;i++)ctx.fillRect(-36+i*11,ty1-12,2.5,13);
  }else if(id==='olya'){
    ctx.fillStyle=P.acc;poly(ctx,[[-21,ty0-3],[21,ty0-3],[2,ty0+64]]);ctx.fill();
    ctx.fillStyle='#D2C2A4';poly(ctx,[[8,ty0-3],[21,ty0-3],[2,ty0+64]]);ctx.fill();
    ctx.strokeStyle=P.top2;ctx.lineWidth=5;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(-22,ty0-2);ctx.lineTo(2,ty0+66);ctx.moveTo(22,ty0-2);ctx.lineTo(2,ty0+66);ctx.stroke();
    ctx.fillStyle=P.top2;ctx.fillRect(-50,ty1-12,100,16);
    ctx.fillStyle=P.acc;poly(ctx,[[8,ty0-8],[24,ty0-8],[14,ty0+16]]);ctx.fill();poly(ctx,[[-8,ty0-8],[-24,ty0-8],[-14,ty0+16]]);ctx.fill();
    ctx.fillStyle=shadeC(P.acc,0.14);poly(ctx,[[-8,ty0-8],[-2,ty0-8],[-12,ty0+15]]);ctx.fill();
    ctx.fillStyle=P.top2;circ(ctx,6,ty0+80,3);ctx.fill();circ(ctx,6,ty0+104,3);ctx.fill();
  }else if(id==='dasha'){
    ctx.strokeStyle=P.top2;ctx.lineWidth=3.5;ctx.lineCap='round';
    for(let i=0;i<3;i++){const qy=ty0+36+i*25;ctx.beginPath();ctx.moveTo(-50,qy+4);ctx.quadraticCurveTo(0,qy+12,50,qy+4);ctx.stroke();}
    ctx.fillStyle=shadeC(P.top,0.2);ctx.fillRect(-1.5,ty0,3,ty1-ty0);
  }else if(id==='igor'){
    ctx.fillStyle=P.top2;ctx.fillRect(-50,ty0,100,15);
    ctx.fillStyle='rgba(255,255,255,0.10)';ctx.fillRect(-50,ty0,100,2.5);
    ctx.fillStyle=P.top2;rr(ctx,8,ty0+36,26,24,4);ctx.fill();
    ctx.fillStyle=PAL.metal;rr(ctx,17,ty0+19,7,21,3);ctx.fill();
    ctx.fillStyle=PAL.metalShade;rr(ctx,21,ty0+19,3,21,1.5);ctx.fill();
    ctx.fillStyle='rgba(0,0,0,0.14)';ctx.fillRect(9,ty0+47,24,3);
    ctx.fillStyle=P.top2;ctx.fillRect(-50,ty1-11,100,14);
    ctx.fillStyle='rgba(255,255,255,0.10)';ctx.fillRect(-50,ty1-11,100,2);
  }
  if(wt>0.004){ctx.fillStyle=`rgba(255,214,130,${0.24*wt})`;ctx.fillRect(34,ty0-4,12,ty1-ty0+10);}
  ctx.restore();
  if(id==='zhenya'){
    ctx.fillStyle=P.acc;rr(ctx,-32,RIG.neckY+st.cr-13,64,22,11);ctx.fill();
    ctx.save();rr(ctx,-32,RIG.neckY+st.cr-13,64,22,11);ctx.clip();ctx.fillStyle='#D2C2A4';ctx.fillRect(17,RIG.neckY+st.cr-14,18,24);ctx.fillStyle='rgba(0,0,0,0.10)';for(let i=0;i<4;i++)ctx.fillRect(-24+i*12,RIG.neckY+st.cr-12,2.5,20);ctx.restore();
    ctx.save();ctx.translate(-13,RIG.neckY+st.cr+4);ctx.rotate(R2(-6));
    ctx.fillStyle=P.acc;rr(ctx,-9,0,19,46,8);ctx.fill();
    ctx.save();rr(ctx,-9,0,19,46,8);ctx.clip();ctx.fillStyle='#D2C2A4';ctx.fillRect(3,0,8,48);ctx.fillStyle='rgba(0,0,0,0.12)';for(let i=0;i<3;i++)ctx.fillRect(-6,36+i*4.2,12,1.8);ctx.restore();
    ctx.restore();
  }
  if(id==='igor'){ctx.fillStyle=P.top2;rr(ctx,-21,RIG.neckY+st.cr-7,42,18,7);ctx.fill();}
  if(id==='dasha'){
    ctx.fillStyle=P.under;rr(ctx,-20,RIG.neckY+st.cr-3,40,17,8);ctx.fill();
    ctx.fillStyle='rgba(0,0,0,0.10)';for(let i=0;i<4;i++)ctx.fillRect(-13+i*8,RIG.neckY+st.cr,2,11);
  }
  if(id==='olya'){ctx.fillStyle=P.acc;ell(ctx,0,RIG.neckY+st.cr+2,21,9);ctx.fill();}
}
function drawClipboard(ctx,hL,hR,t){
  const C=CLIPBOARD,penA=1-S(t,18.05,18.20),vis=1-S(t,18.20,18.55);
  if(vis>0.01){
    ctx.save();ctx.globalAlpha=vis;ctx.translate(hL.hx+9,hL.hy-13+14*(1-vis));ctx.rotate(R2(-8));
    ctx.fillStyle=C.c;rr(ctx,-C.w/2,-C.h/2,C.w,C.h,C.r);ctx.fill();
    ctx.save();rr(ctx,-C.w/2,-C.h/2,C.w,C.h,C.r);ctx.clip();ctx.fillStyle=C.shade;ctx.fillRect(C.w/2-7,-C.h/2,8,C.h);ctx.fillRect(-C.w/2,C.h/2-5,C.w,6);ctx.restore();
    ctx.fillStyle=C.paper;rr(ctx,-C.w/2+4,-C.h/2+7,C.w-8,C.h-13,2);ctx.fill();
    ctx.fillStyle='rgba(18,48,58,0.26)';for(let i=0;i<4;i++)ctx.fillRect(-C.w/2+8,-C.h/2+14+i*6,(i===3?8:15),2);
    ctx.fillStyle=C.clip;rr(ctx,-7,-C.h/2-3,14,10,2.5);ctx.fill();
    ctx.fillStyle=shadeC(C.clip,0.2);rr(ctx,1,-C.h/2-3,6,10,2);ctx.fill();
    ctx.restore();
  }
  if(penA>0.01){
    ctx.save();ctx.globalAlpha=penA;ctx.translate(hR.hx+1,hR.hy);ctx.rotate(R2(-24));
    ctx.strokeStyle=C.penC;ctx.lineWidth=4.2;ctx.lineCap='round';seg(ctx,0,-12,0,9);
    ctx.strokeStyle=PAL.metal;ctx.lineWidth=3;seg(ctx,0,10,0,13);
    ctx.restore();
  }
}
// radio in Igor's R hand 6.10–9.30 (pulled 6.10–6.35, LED 6.55–8.70, pocketed 9.00–9.30)
function drawRadio(ctx,hR,t){
  const R=RADIO,a=S(t,6.10,6.35),hide=1-S(t,9.00,9.30),vis=a*hide;
  if(vis<=0.01)return;
  ctx.save();ctx.globalAlpha=vis;ctx.translate(hR.hx+5,hR.hy-10-12*(1-a));ctx.rotate(R2(8));
  ctx.strokeStyle=PAL.steelDark;ctx.lineWidth=3.2;ctx.lineCap='round';seg(ctx,-6,-20,-6,-20-R.antH);
  ctx.fillStyle=PAL.steelMid;circ(ctx,-6,-20-R.antH,2.6);ctx.fill();
  ctx.fillStyle=R.c;rr(ctx,-R.w/2,-R.h/2,R.w,R.h,R.r);ctx.fill();
  ctx.save();rr(ctx,-R.w/2,-R.h/2,R.w,R.h,R.r);ctx.clip();ctx.fillStyle=R.shade;ctx.fillRect(R.w/2-7,-R.h/2,8,R.h);ctx.fillRect(-R.w/2,R.h/2-6,R.w,7);
  ctx.fillStyle='rgba(255,255,255,0.12)';
  for(let i=0;i<4;i++)ctx.fillRect(-8,-4+i*5,11,2);
  ctx.restore();
  const on=(t>=6.55&&t<=8.70);
  ctx.fillStyle=on?R.ledOn:R.ledOff;circ(ctx,4,-15,3.2);ctx.fill();
  if(on){ctx.fillStyle=rgba(R.ledOn,0.35);circ(ctx,4,-15,6);ctx.fill();}
  ctx.fillStyle=PAL.mustard;rr(ctx,2,-14,7,7,2);ctx.fill();
  ctx.fillStyle=PAL.steelDark;rr(ctx,-8,-15,6,8,2);ctx.fill();
  ctx.restore();
}
function drawPerson(ctx,id,t,wt){
  const worldM=ctx.getTransform();
  const P=CAST[id];
  const px=moveX(id,t),fy=feetY(id,t);
  const st=getState(id,t);
  const v=(moveX(id,t+0.01)-moveX(id,t-0.01))/0.02;
  const walk=clamp((Math.abs(v)-6)/36,0,1);
  const stride=px/18;
  let bob=-4*Math.abs(Math.sin(stride))*walk;
  if(id==='zhenya'&&t<0.70)bob+=-5*(1-S(t,0.50,0.70));
  const liftL=9*Math.max(0,Math.sin(stride))*walk,liftR=9*Math.max(0,Math.sin(stride+Math.PI))*walk;
  ctx.save();ctx.translate(px,fy+bob);ctx.scale(P.k,P.k);
  const br=IDLE.breathAmp*breathEnv(t)*Math.sin(PI2*IDLE.breathHz*t+IDLE.phase[id]);
  const hipY=RIG.hipY+st.cr,hip=[0,hipY],shY=RIG.shY+br;
  const sL=rot2rel(-RIG.shHalf,shY,st.lean,hip),sR=rot2rel(RIG.shHalf,shY,st.lean,hip);
  const neck=rot2rel(0,RIG.neckY+st.cr,st.lean,hip);
  const headRot=st.lean+st.head;
  const headC=[neck[0]+Math.sin(R2(headRot))*48,neck[1]-Math.cos(R2(headRot))*48];
  const g={hip,neck,headRot,headC,sL,sR,TL:st.L,TR:st.R};
  // legs
  const ankles={L:[-RIG.ankleX,RIG.ankleY-bob-liftL],R:[RIG.ankleX,RIG.ankleY-bob-liftR]};
  if(id==='zhenya'&&t<0.50){ankles.L=[4,(854-(fy+bob))/P.k-15];}
  for(const side of ['L','R']){
    const sgn=side==='L'?-1:1,A=[sgn*RIG.hipHalf,hipY],C=ankles[side];
    const k1=ik2(A[0],A[1],C[0],C[1],RIG.thigh,RIG.shin,1),k2=ik2(A[0],A[1],C[0],C[1],RIG.thigh,RIG.shin,-1);
    const K=(sgn<0)?(k1.ex<k2.ex?k1:k2):(k1.ex>k2.ex?k1:k2);
    ctx.beginPath();capsuleAdd(ctx,A[0],A[1],K.ex,K.ey,STROKE.leg);capsuleAdd(ctx,K.ex,K.ey,K.hx,K.hy,STROKE.leg);
    ctx.fillStyle=P.legs;ctx.fill();
    ctx.save();ctx.clip();ctx.fillStyle=shadeC(P.legs,0.22);
    shadeStrip(ctx,A[0],A[1],K.ex,K.ey,STROKE.leg);shadeStrip(ctx,K.ex,K.ey,K.hx,K.hy,STROKE.leg);ctx.restore();
    const ax=K.hx,ay=K.hy;
    ctx.fillStyle=P.shoe;rr(ctx,ax-21+sgn*6,ay-1,44,17,[9,9,4,4]);ctx.fill();
    ctx.save();rr(ctx,ax-21+sgn*6,ay-1,44,17,[9,9,4,4]);ctx.clip();
    ctx.fillStyle='rgba(0,0,0,0.24)';ctx.fillRect(ax-26,ay+11,54,6);
    if(sgn<0)ctx.fillRect(ax-26,ay-2,13,20);else ctx.fillRect(ax+12,ay-2,16,20);
    ctx.restore();
  }
  // torso group (rotated about hip)
  ctx.save();ctx.translate(hip[0],hip[1]);ctx.rotate(R2(st.lean));ctx.translate(-hip[0],-hip[1]);
  ctx.fillStyle=P.skin;rr(ctx,-11,RIG.neckY+st.cr-10,22,26,7);ctx.fill();
  ctx.save();rr(ctx,-11,RIG.neckY+st.cr-10,22,26,7);ctx.clip();ctx.fillStyle=shadeC(P.skin,0.16);ctx.fillRect(2,RIG.neckY+st.cr-12,12,30);ctx.restore();
  drawTorso(ctx,id,P,st,br,t,wt);
  ctx.restore();
  // Dasha: star box (+ star inside it until 12.15) in world coords, between torso and arms
  if(id==='dasha'){
    ctx.save();ctx.setTransform(worldM);
    drawStarBox(ctx,t,'back');if(t<12.15)drawStar(ctx,t);drawStarBox(ctx,t,'front');
    ctx.restore();
  }
  // head
  ctx.save();ctx.translate(neck[0],neck[1]);ctx.rotate(R2(headRot));ctx.translate(0,RIG.headCY);drawHead(ctx,id,P,t,st,wt);ctx.restore();
  // arms + held props (mugs / mandarin come up from below hip level during 19.80–20.70)
  const hL=drawArm(ctx,id,'L',st,g,t,wt),hR=drawArm(ctx,id,'R',st,g,t,wt);
  const pop=S(t,19.80,20.00);
  if(id==='zhenya')drawHeldMug(ctx,hR.hx,hR.hy,'#F6E9D2',t,pop,1);
  if(id==='dasha')drawHeldMug(ctx,hR.hx,hR.hy,'#9E2F3C',t,pop,1);
  if(id==='igor'){drawHeldMug(ctx,hL.hx,hL.hy,'#F6E9D2',t,pop,-1);drawRadio(ctx,hR,t);}
  if(id==='olya'){
    drawClipboard(ctx,hL,hR,t);
    if(pop>0.001)drawMandarin(ctx,hL.hx-2,hL.hy-9,-8+5*Math.sin(PI2*0.3*t),15,pop);
  }
  ctx.restore();
}
// C. draw order Даша, Игорь, Оля, Женя — nobody crosses anybody
function drawCast(ctx,t,wt){
  for(const id of ['dasha','igor','olya','zhenya'])drawPerson(ctx,id,t,wt);
}
// G. ribbon loop (in front of the hook, behind the star) + star, from 12.15
function drawStarLayer(ctx,t){
  if(t<12.15)return;
  if(t<17.90){
    const p=starPos(t),H=hookPoint(t);
    let tx,ty;
    if(t<12.70){tx=p[0];ty=p[1]-STAR.R;}
    else{const a=R2(starAngle(t));tx=p[0]-STAR.R*Math.sin(a);ty=p[1]-STAR.R*Math.cos(a);}
    drawRibbonLoop(ctx,tx,ty,H[0],H[1]);
  }else{
    // loop shortens to 0 behind the star over 17.95–18.15
    const f=1-S(t,17.95,18.15),p=starPos(t),tx=p[0],ty=p[1]-STAR.R;
    if(f>0.01)drawRibbonLoop(ctx,tx,ty,tx,ty-12*f);
  }
  drawStar(ctx,t);
}

// ───────────────────────────── 13. LIGHTING PASS ─────────────────────────────
function drawLights(ctx,t,wt){
  // single Beat-4 warm honey room bloom W(t)
  if(wt>0.002){
    ctx.save();wallPath(ctx);ctx.clip('evenodd');
    const g=ctx.createRadialGradient(WARM_VEIL.cx,WARM_VEIL.cy,0,WARM_VEIL.cx,WARM_VEIL.cy,WARM_VEIL.r);
    g.addColorStop(0,`rgba(255,208,106,${0.21*wt})`);
    g.addColorStop(0.5,`rgba(240,138,50,${0.07*wt})`);
    g.addColorStop(1,'rgba(240,138,50,0)');
    ctx.fillStyle=g;ctx.fillRect(0,0,FILM.W,FILM.H);
    ctx.restore();
  }
  if(t>=LOADER.tShow){
    const lx=loaderX(t),bob=loaderBob(t),hl=LOADER.light,hlK=1-0.6*wt;
    // headlight glow r 150 rgba(255,227,160,0.30), drops to 40 % with W(t)
    if(hlK>0.01){
      ctx.save();ctx.globalCompositeOperation='lighter';
      const gx=lx+hl.dx,gy=hl.y+bob;
      ctx.fillStyle=gradGlow(ctx,gx,gy,hl.glowR,[[0,`rgba(255,227,160,${0.30*hlK})`],[0.45,`rgba(255,227,160,${0.11*hlK})`],[1,'rgba(255,227,160,0)']]);
      circ(ctx,gx,gy,hl.glowR);ctx.fill();
      ctx.restore();
    }
    // roof beacon radial glow (smooth 1.08 Hz, never flashing; ends at 0 by 20.80)
    const bi=beaconI(t);
    if(bi>0.01){
      const bx=lx+LOADER.beacon.dx*LOADER.scale,by=LOADER.floorY+bob+(LOADER.beacon.dy*LOADER.scale-6),gr=LOADER.beacon.glowR*LOADER.scale*(0.78+0.4*bi);
      ctx.fillStyle=gradGlow(ctx,bx,by,gr,[[0,`rgba(255,168,52,${0.52*bi})`],[0.45,`rgba(255,168,52,${0.20*bi})`],[1,'rgba(255,168,52,0)']]);
      circ(ctx,bx,by,gr);ctx.fill();
    }
  }
  // star glow (glowR 140)
  const sg=starGlow(t);
  if(sg>0.004){
    const p=starPos(t),gr=STAR.glowR*(0.85+0.35*clamp(sg));
    ctx.save();ctx.globalCompositeOperation='lighter';
    ctx.fillStyle=gradGlow(ctx,p[0],p[1],gr,[[0,`rgba(255,240,179,${0.50*sg})`],[0.45,`rgba(255,208,106,${0.20*sg})`],[1,'rgba(255,208,106,0)']]);
    circ(ctx,p[0],p[1],gr);ctx.fill();
    ctx.restore();
  }
  // floating golden motes (t >= 18.2)
  if(t>=MOTES.tOn){
    const f=S(t,MOTES.tOn,19.40);
    for(const m of MOTES_P){
      const y=MOTES.y0+mod((m.y-MOTES.y0)-m.v*t,690),x=m.x+12*Math.sin(PI2*0.25*t+m.ph);
      const a=m.a*f*(0.62+0.38*Math.sin(PI2*0.35*t+m.ph2));
      if(a<=0.01)continue;
      ctx.fillStyle=`rgba(255,214,130,${a*0.28})`;circ(ctx,x,y,m.r*2.2);ctx.fill();
      ctx.fillStyle=`rgba(255,214,130,${a})`;circ(ctx,x,y,m.r);ctx.fill();
    }
  }
}

// ───────────────────────────── 14. TYPOGRAPHY (one centred axis, x = 960) ─────────────────────────────
// The 236 px "2027" is the only display glyph large enough for Skia's AA path to depend on glyph-cache history,
// so it is rasterised once into a transparent layer (same pixels for every frame and every render order).
let YEAR_LAYER=null;
function buildYearLayer(){
  const s=fitSize(ctx,TEXT.gYear,'gYear',TYPE.gYear.maxW);
  const w=measure(ctx,TEXT.gYear,'gYear',s);
  const cv=document.createElement('canvas');cv.width=Math.ceil(w+200);cv.height=420;
  const g=cv.getContext('2d'),cx=cv.width/2;
  setFont(g,'gYear',s);g.textAlign='center';g.textBaseline='alphabetic';g.letterSpacing='0px';
  g.fillStyle=TEXT_POS.shadow;g.fillText(TEXT.gYear,cx,TEXT_POS.gYear[1]+TEXT_POS.shadowDy);
  g.fillStyle=PAL.goldShade;g.fillText(TEXT.gYear,cx+6,TEXT_POS.gYear[1]+6);
  g.fillStyle=PAL.gold;g.fillText(TEXT.gYear,cx,TEXT_POS.gYear[1]);
  YEAR_LAYER={cv,w,s};
}
function drawTypography(ctx,t){
  // Beat-5 soft elliptical scrim: centre (960,290) rx 480 ry 260, night colour, alpha 0.34*greetA fading to 0 at the edge
  const greetA=S(t,20.60,21.50);
  if(greetA>0.001){
    const sc=TEXT_POS.scrim,sa=sc.a*greetA;
    ctx.save();ctx.translate(sc.cx,sc.cy);ctx.scale(sc.rx,sc.ry);
    const g=ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,`rgba(18,48,58,${sa})`);g.addColorStop(0.5,`rgba(18,48,58,${sa*0.86})`);g.addColorStop(1,'rgba(18,48,58,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,1,0,PI2);ctx.fill();
    ctx.restore();
  }
  // Beat-5 greeting lockup (rises 14 px & fades in 20.60 → 21.50)
  if(greetA>0.001){
    const gd=14*(1-Q(t,20.60,21.50));
    const ks=TALK[5][1]-0.05;                 // kicker starts at L06 start − 0.05, 0.60 s fade, 10 px rise
    const kA=S(t,ks,ks+0.60),kd=10*(1-Q(t,ks,ks+0.60));
    ctx.save();ctx.globalAlpha=greetA;
    let s=fitSize(ctx,TEXT.gTop,'gTop',TYPE.gTop.maxW);
    drawText(ctx,TEXT.gTop,960,TEXT_POS.gTop[1]+gd,'gTop',s,PAL.creamBright);
    if(!YEAR_LAYER)buildYearLayer();
    ctx.drawImage(YEAR_LAYER.cv,Math.round(960-YEAR_LAYER.cv.width/2),Math.round(gd));
    s=fitSize(ctx,TEXT.gComp,'gComp',TYPE.gComp.maxW);
    drawText(ctx,TEXT.gComp,960,TEXT_POS.gComp[1]+gd,'gComp',s,PAL.cream);
    ctx.restore();
    if(kA>0.001){
      s=fitSize(ctx,TEXT.gKick,'gKick',TYPE.gKick.maxW);
      drawText(ctx,TEXT.gKick,960,TEXT_POS.gKick[1]+kd,'gKick',s,PAL.creamBright,kA);
    }
  }
  // Frame-0 title lockup (0.00 – 2.50, fade 2.10 – 2.50); no rule
  const ta=1-S(t,2.10,2.50);
  if(ta>0.001){
    const sEye=fitSize(ctx,TEXT.eyebrow,'eyebrow',TYPE.eyebrow.maxW);
    drawText(ctx,TEXT.eyebrow,960,TEXT_POS.eyebrow[1],'eyebrow',sEye,PAL.cream,0.90*ta);
    const sTit=fitSize(ctx,TEXT.title,'title',TYPE.title.maxW);
    drawText(ctx,TEXT.title,960,TEXT_POS.title[1],'title',sTit,PAL.creamBright,ta);
  }
  // captions c1..c4: in = talk start, end = min(maxEnd, talk end + 0.45)
  for(const item of CAPTION_MAP){
    const e=TALK[item.talkIdx];if(!e)continue;
    const a=e[1],b=e[2],end=Math.min(item.maxEnd,b+0.45);
    if(end-a<=0.05)continue;
    const alpha=S(t,a,a+0.16)*(1-S(t,end-0.16,end));
    if(alpha<=0.001)continue;
    const rise=8*(1-S(t,a,a+0.20)),str=TEXT[item.key];
    const size=fitSize(ctx,str,'caption',TYPE.caption.maxW);
    drawText(ctx,str,960,TEXT_POS.caption[1]+rise,'caption',size,PAL.creamBright,alpha);
  }
}

// ───────────────────────────── 15. FRAME ─────────────────────────────
const canvas=document.getElementById('c');
const ctx=canvas.getContext('2d');
let lastT=0;
function drawFloorPool(ctx,t,wt){
  if(t<LOADER.tShow)return;
  const hl=LOADER.light,lx=loaderX(t),a=(1-0.6*wt);
  if(a<=0.01)return;
  ctx.save();ctx.globalCompositeOperation='lighter';
  ctx.translate(lx+hl.poolDx,hl.poolY);ctx.scale(hl.poolRx,hl.poolRy);
  const pg=ctx.createRadialGradient(0,0,0,0,0,1);
  pg.addColorStop(0,`rgba(255,227,160,${0.18*a})`);pg.addColorStop(0.55,`rgba(255,227,160,${0.10*a})`);pg.addColorStop(1,'rgba(255,227,160,0)');
  ctx.fillStyle=pg;ctx.beginPath();ctx.arc(0,0,1,0,PI2);ctx.fill();
  ctx.restore();
}
function renderAt(t){
  t=clamp(+t||0,0,FILM.DUR);lastT=t;
  const wt=W(t);
  ctx.setTransform(1,0,0,1,0,0);
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetX=0;ctx.shadowOffsetY=0;
  ctx.clearRect(0,0,FILM.W,FILM.H);
  // world layers (camera: 2.5 % push-in about (960,890) from 20.20 to 29.70); text & grain are NOT scaled
  ctx.save();
  const z=zoomAt(t);
  if(z!==1){ctx.translate(960,890);ctx.scale(z,z);ctx.translate(-960,-890);}
  drawOutside(ctx,t);
  drawRoomShell(ctx,t,wt);
  drawGarland(ctx,t,wt);
  drawClock(ctx,t,wt);
  drawGarlandBulbs(ctx,t);
  drawShadows(ctx,t);
  drawFloorPool(ctx,t,wt);
  drawTree(ctx,t,wt);
  drawCrates(ctx,t,wt);
  drawStool(ctx,t);
  if(t>=LOADER.tShow)drawLoader(ctx,t,wt);
  drawCast(ctx,t,wt);
  drawStarLayer(ctx,t);
  drawLights(ctx,t,wt);
  ctx.restore();
  drawTypography(ctx,t);
  ctx.save();ctx.globalAlpha=GRAIN.a;ctx.drawImage(GRAIN_CANVAS,0,0);ctx.restore();
}
window.renderAt=renderAt;
// read-only probe for the QA motion check of Sasha's FK arm (no effect on rendering)
window.__sashaProbe=function(t){const a=sashaArm(t),u=R2(a[0]),f=R2(a[1]),sh=[SASHA.shRX,SASHA.shY];
  const el=[sh[0]+SASHA.uArm*Math.cos(u),sh[1]+SASHA.uArm*Math.sin(u)],hd=[el[0]+SASHA.fArm*Math.cos(f),el[1]+SASHA.fArm*Math.sin(f)];
  return {upper:a[0],fore:a[1],elbow:el,hand:hd};};
LOGO.img.src='data:image/png;base64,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';
renderAt(0);
// ready = fonts loaded AND logo decoded (so no async file load and every frame after __fontsReady has the badge)
Promise.all([(document.fonts&&document.fonts.ready)?document.fonts.ready:Promise.resolve(),
  new Promise(res=>{if(LOGO.ready)return res();LOGO.img.onload=()=>{LOGO.ready=true;res();};LOGO.img.onerror=()=>res();})])
  .then(()=>{buildYearLayer();renderAt(lastT);window.__fontsReady=true;});
})();
