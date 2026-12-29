/* КОРЕНЬ СВЕРХУ. — 26.00 s Canvas2D film, 1920x1080, 30 fps.
   Plain browser JS, no assets, no libraries, system fonts only.
   Every value is a pure function of t; seeded arrays are built once on load. */
(function () {
'use strict';

// ───────────────────────────── 1. DESIGN TABLES ─────────────────────────────
const FILM={W:1920,H:1080,FPS:30,DUR:33.0,FRAMES:990,CX:960,CY:540};
const PAL={
 night:'#12303A',skyTop:'#0D2530',skyMid:'#12303A',skyLow:'#1A3F4A',moon:'#DCE3D2',
 wall:'#1E4650',wallWarm:'#2C5A55',wallShade:'#193C46',slab:'#0E2830',slabEdge:'#173A44',plank:'#8A5A3C',plankShade:'#6E4530',
 trim:'#D9CDB2',trimShade:'#A99F88',desk:'#B9794A',deskShade:'#8F5836',laptop:'#9DB0AE',laptopShade:'#758A8A',
 spruce:'#1F5B4A',spruceLight:'#2F7A60',spruceDark:'#174638',trunk:'#7A4B33',trunkShade:'#5C3626',
 cream:'#F6E9D2',mandarin:'#F08A32',mandarinShade:'#CC6A20',burgundy:'#9E2F3C',mustard:'#E0A93B',
 green:'#5E9B5A',blue:'#6FA0C4',gold:'#FFD06A',goldDeep:'#E6A437',metal:'#A9B7B5',metalShade:'#7B8C8C',ink:'#12303A'};
const STROKE={limbArm:25,limbLeg:30,lanyard:5,cable:4,string:2.5,brow:5,mouth:4.5,glasses:4,arrow:6,tick:8,caret:6,braid:20};
const FONT={sans:'"PT Sans Narrow"',mono:'"PT Mono"',weight:700};
const TYPE={
 promptBig:{f:'sans',s:116,min:104,lh:1.05,tr:0}, header:{f:'sans',s:48,min:44,lh:1.1,tr:0.5},
 promptSent:{f:'sans',s:64,min:64,lh:1.05,tr:0}, bubble:{f:'sans',s:76,min:64,lh:1.07,tr:0},
 bubbleShort:{f:'sans',s:92,min:72,lh:1.0,tr:0}, star:{f:'sans',s:70,min:64,lh:1.08,tr:0},
 result:{f:'sans',s:72,min:64,lh:1.03,tr:0}, label:{f:'sans',s:40,min:40,lh:1,tr:1},
 root:{f:'sans',s:42,min:40,lh:1,tr:0.5}, diff:{f:'mono',s:38,min:38,lh:1.26,tr:0}, test:{f:'sans',s:46,min:42,lh:1,tr:0},
 gLarge:{f:'sans',s:86,min:78,lh:1,tr:0}, gWord:{f:'sans',s:120,min:108,lh:1,tr:0}, gYear:{f:'sans',s:256,min:228,lh:1,tr:0},
 gSmallL:{f:'sans',s:54,min:46,lh:1.04,tr:0}, gSmallR:{f:'sans',s:48,min:44,lh:1.04,tr:0},
 // v2 classes (revision 76)
 winTitle:{f:'sans',s:40,min:40,lh:1,tr:0}, winHead:{f:'sans',s:44,min:40,lh:1,tr:0}, winRow:{f:'sans',s:40,min:40,lh:1,tr:0}, winCard:{f:'sans',s:50,min:40,lh:1,tr:0},
 code:{f:'mono',s:38,min:38,lh:1,tr:0}, req:{f:'sans',s:72,min:64,lh:1,tr:0}, cardLabel:{f:'sans',s:40,min:36,lh:1,tr:0}, cardMain:{f:'sans',s:64,min:64,lh:1,tr:0},
 aiMed:{f:'sans',s:64,min:64,lh:1.156,tr:0}, label2:{f:'sans',s:44,min:40,lh:1,tr:0}, changeSans:{f:'sans',s:42,min:42,lh:1,tr:0},
 gName:{f:'sans',s:56,min:50,lh:1,tr:0}, gBig:{f:'sans',s:96,min:88,lh:1,tr:0}};
const BUBBLE={
 ai:{fill:'#E8EEE6',ink:PAL.ink,label:'#4D717A',radius:30,square:8,pad:28},
 team:{fill:'#FFE8C2',ink:PAL.ink,label:'#8A5A3C',radius:34,pad:30},
 send:{r:42,rSmall:32,fill:PAL.mandarin,down:'#CF6C20',arrow:'#FFF6E4'}, caret:{fill:PAL.burgundy,w:6},
 inDur:0.16,outDur:0.15,fromScale:0.94,swapDur:0.14};
const DIFF={neutral:'#3B5660',minus:PAL.burgundy,plus:'#1F6B4E',tick:'#1F6B4E',divider:'rgba(18,48,58,0.18)',minusRow:'rgba(158,47,60,0.10)',plusRow:'rgba(31,107,78,0.12)'};
const GREET={text:'#FFF3DA',year:'#FFC95F',small:'#F6E9D2',scrim:'#0D2530',scrimA:0.48,shadow:'rgba(6,20,26,0.45)',shadowDy:4,maxW:532,cxL:350,cxR:1570};
const SEED={snow:20271,roofs:20272,grain:20273,ornaments:20274,bulbs:20275,blink:20276,audio:20277};

const OUT={
 sky:[{y:0,h:360,c:'#0D2530'},{y:360,h:340,c:'#12303A'},{y:700,h:380,c:'#1A3F4A'}],
 moon:{x:1700,y:170,r:46,c:'#DCE3D2',shade:{dx:14,dy:-6,r:40,c:'#C5D0C2'},halo:{r:92,a:0.08}},
 roofs:[[-20,150,918,'gable',2],[120,130,944,'flat',1],[242,170,900,'gable',3],[402,120,936,'flat',2],[512,160,914,'gable',2],
  [662,180,950,'flat',2],[832,140,930,'gable',1],[962,190,956,'flat',2],[1142,150,934,'gable',2],
  [1282,190,990,'flat',0],[1462,170,984,'gable',0],[1622,150,992,'flat',0],[1762,190,986,'gable',0]],
 roofBack:'#17363F',roofFront:'#0C222B',roofSnow:'#6F8C92',lit:{c:'#D9A24A',w:12,h:16,a:0.75}};
const ROOM={
 outer:[-40,-40,1960,1120],inner:[0,40,1920,930],
 slab:{c:'#0E2830',edge:'#173A44',edgeW:8},
 floor:{y:930,h:28,c:'#8A5A3C',shade:'#6E4530',jointsX:[150,390,610,870,1120,1370,1590,1810],jointW:3},
 joists:{y:986,h:22,w:120,step:240,x0:60,c:'#173A44'},
 ceiling:{y:40,lipH:10,c:'#285660'},
 wallBand:{y:820,h:110,c:'#193C46'},skirting:{y:914,h:16,c:'#315A5E'},
 windows:[{open:[68,92,632,502]},{open:[1288,92,1852,502]}],
 window:{radius:8,frame:12,c:'#D9CDB2',shade:'#A99F88',sill:{over:14,h:14},glassTint:'rgba(120,170,180,0.05)'}};
const GRAIN={seed:20273,w:1920,h:1080,a:0.045};

const RIG={hip:[0,-128],hipHalf:18,ankleX:22,ankleY:-14,thigh:59,shin:59,
 shoulderY:-246,shoulderHalf:46,upperArm:62,foreArm:58,handR:13,
 neckY:-262,headCY:-50,headRx:43,headRy:47};
const PEOPLE={
 a:{name:'Гарнитура',x:420,xAfter:1500,k:0.98,skin:'#E8B58F',hair:'#5A3A2A',top:'#5E9B5A',top2:'#F1E3C6',legs:'#2E4650',shoe:'#D9CDB2',side:-1},
 b:{name:'Спокойный',x:660,xAfter:1260,k:1.04,skin:'#DDA27A',hair:'#3A2B27',top:'#E0A93B',top2:'#C48D29',legs:'#3D3B45',shoe:'#7A4B33',side:-1},
 c:{name:'Девушка',x:850,xAfter:1070,k:0.97,skin:'#F0C4A0',hair:'#8A4B2C',top:'#9E2F3C',top2:'#7F2330',legs:'#2B4A5A',shoe:'#F6E9D2',side:-1},
 d:{name:'Энтузиаст',x:1090,xAfter:830,k:1.00,skin:'#E9B88F',hair:'#6B3E24',top:'#F08A32',top2:'#CE6E1F',legs:'#34505A',shoe:'#F6E9D2',side:1},
 e:{name:'Педант',x:1400,xAfter:520,k:1.00,skin:'#F2CBAA',hair:'#4A4644',top:'#6FA0C4',top2:'#54757A',legs:'#29404C',shoe:'#4B3027',side:1}};
const FACE={eyeX:17,eyeY:-2,eye:{rx:4.8,ry:7.2,c:'#12303A'},gazePx:[4,3],browY:-19,browL:17,nose:{x:0,y:8,r:5},mouthY:22,
 cheeks:{x:27,y:13,r:8,c:'#D9705A',a:0.22},ears:{x:43,y:3,rx:8,ry:11}};
const EXPR={
 neutral:{eye:1,by:0,br:0,mw:10,mc:3,mo:0}, focus:{eye:0.8,by:2,br:6,mw:9,mc:2,mo:0},
 surprise:{eye:1.25,by:-8,br:-4,mw:7,mc:0,mo:8}, puzzled:{eye:1,by:-3,br:10,mw:10,mc:-2,mo:0,oneBrow:-6},
 sincere:{eye:0.95,by:-4,br:0,mw:10,mc:2,mo:0}, kind:{eye:0.9,by:-3,br:-8,mw:13,mc:7,mo:0},
 calm:{eye:0.72,by:0,br:0,mw:11,mc:4,mo:0}, wait:{eye:1.05,by:-5,br:-3,mw:7,mc:0,mo:0},
 smile:{eye:0.9,by:-4,br:-4,mw:15,mc:9,mo:0}, delighted:{eye:1.05,by:-8,br:-6,mw:16,mc:10,mo:9}, glad:{eye:0.55,by:-6,br:-4,mw:17,mc:11,mo:7}};
const BLINK={dur:0.13,times:{a:[1.34,3.98,5.62,7.10,9.70,13.42,14.05,16.80,18.70,21.4,23.4],b:[0.92,5.20,8.12,10.62,13.66,14.92,17.90,20.9,23.1],c:[1.12,5.44,7.32,10.76,13.50,14.18,16.60,20.3,22.7,24.4],d:[1.46,4.22,5.90,8.92,13.58,14.74,17.12,21.2,23.6],e:[0.74,5.08,8.22,10.88,13.74,15.08,17.82,20.6,22.2]}};
// Talking mouths — v2 voice table (round-2/voice-table.md): speaker, start, end (AI lines L02/L03/L06 have no character mouth)
const TALK=[['d',0.300,1.714],['d',1.900,3.297],['e',10.650,11.908],['c',12.650,13.778],['b',20.850,22.041],['c',22.450,24.143],
 ['c',28.200,30.954],['d',31.050,31.998],['e',31.070,31.895],['b',31.090,32.037],['a',31.110,31.927]];
const BADGE={strap:'#2B6F78',card:'#F6E9D2',accent:'#F08A32',w:30,h:38,r:5,len:84};
const POSES={
a:[{t:0,d:0,lean:7,head:6,cr:0,L:[-12,-184],R:[17,-190],hL:'grip',hR:'grip',x:'focus',g:[1,0.2]},
 {t:1.75,d:.35,lean:12,head:3,x:'neutral'},{t:2.95,d:.25,lean:-2,head:-7,cr:14,x:'surprise',g:[1,-.8]},{t:3.70,d:.12,cr:26},{t:3.92,d:.28,lean:2,head:0,cr:0,x:'puzzled'},
 {t:4.35,d:.50,head:30,g:[.8,-.4]},{t:6.22,d:.40,head:0,x:'neutral'},{t:6.90,d:.25,g:[1,0],x:'sincere'},{t:8.55,d:.25,g:[1,.1],x:'neutral'},
 {t:10.40,d:.30,head:-8,g:[1,-1],x:'wait'},{t:10.62,d:.18,R:[12,-286]},{t:10.86,d:.18,R:[56,-136],L:[-56,-136],hL:'rest',hR:'rest'},
 {t:11.22,d:.23,lean:14,head:-4,cr:8,R:['r',606,690],hR:'grip',L:[-92,-226],hL:'palm',x:'surprise',g:[1,0]},{t:13.12,d:.30,cr:0,lean:5,R:[60,-138],L:[-58,-138],hL:'rest',hR:'rest'},
 {t:13.55,d:.25,g:[1,-.5],x:'puzzled'},{t:14.35,d:.22,head:9,g:[1,.2]},{t:15.25,d:.25,head:-5,g:[1,-.5]},{t:16.35,d:.25,head:3,g:[1,0],x:'sincere'},
 {t:18.72,d:.38,lean:12,R:[178,-270],hR:'palm',x:'smile',g:[1,-.1]},{t:20.25,d:.50,lean:14,head:-6,R:['r',606,690],hR:'grip',L:[-88,-298],hL:'thumb',x:'glad',g:[0,0]}],
b:[{t:0,d:0,lean:4,head:3,cr:0,L:[-48,-138],R:[30,-196],hL:'rest',hR:'grip',x:'calm',g:[1,.2]},{t:.42,d:.28,R:[17,-284],head:-3},{t:1.12,d:.30,R:[30,-196],head:3},
 {t:1.75,d:.35,lean:9},{t:2.95,d:.28,lean:-3,head:-5,cr:12,x:'surprise',g:[1,-.7]},{t:3.70,d:.12,cr:28},{t:3.92,d:.28,lean:0,cr:0,x:'puzzled'},{t:4.35,d:.50,head:30,g:[.8,-.4]},
 {t:6.22,d:.40,head:0,x:'calm'},{t:6.95,d:.25,g:[1,0]},{t:10.40,d:.30,head:-7,g:[1,-1],x:'wait'},
 {t:11.22,d:.20,lean:3,cr:8,R:['r',806,690],L:[-30,-200],hL:'grip',x:'surprise',g:[1,0]},{t:13.15,d:.30,cr:0,lean:0,R:[58,-142],hR:'rest',x:'calm'},
 {t:13.60,d:.25,g:[1,-.4]},{t:14.35,d:.22,head:-7,g:[-1,.1]},{t:15.25,d:.25,head:4,g:[1,-.3]},{t:16.02,d:.24,L:[-38,-226],head:-7,g:[-.7,.8],x:'focus'},{t:16.32,d:.18,head:0,g:[0,0],x:'calm'},
 {t:17.56,d:.20,L:[-15,-286]},{t:17.98,d:.24,L:[-48,-198]},{t:18.40,d:.35,lean:3,R:['r',824,690],hR:'grip',g:[1,0],x:'kind'},{t:20.25,d:.45,L:[-76,-286],head:-3,x:'smile',g:[0,0]}],
c:[{t:0,d:0,lean:6,head:5,cr:0,L:[-50,-138],R:['r',912,754],hL:'rest',hR:'rest',x:'neutral',g:[1,.4]},{t:1.75,d:.35,lean:10},
 {t:2.95,d:.22,lean:-5,head:-8,R:[56,-148],cr:15,x:'surprise',g:[1,-.8]},{t:3.70,d:.12,cr:29},{t:3.92,d:.28,lean:-2,cr:0,x:'puzzled',g:[1,-.1]},{t:4.35,d:.50,head:30,g:[.8,0]},
 {t:6.22,d:.40,head:0,x:'neutral'},{t:6.85,d:.25,g:[1,0]},{t:8.42,d:.22,head:4,x:'kind',g:[1,0]},{t:8.55,d:.22,lean:10,L:['r',918,752],hL:'type'},
 {t:8.66,d:.20,R:['r',946,612],hR:'palm'},{t:9.12,d:.24,R:['r',938,752],hR:'type',g:[1,.7]},{t:10.14,d:.26,lean:0,L:[-52,-138],R:[54,-140],hL:'rest',hR:'rest'},{t:10.40,d:.30,head:-7,x:'wait',g:[1,-.8]},
 {t:11.20,d:.20,cr:9,lean:0,L:['r',802,756],R:['r',900,756],hL:'grip',hR:'grip',x:'surprise',g:[1,0]},{t:13.15,d:.30,cr:0,L:[-54,-140],R:[54,-146],hL:'rest',hR:'rest'},
 {t:13.50,d:.25,x:'puzzled',g:[1,-.1]},{t:14.35,d:.22,head:-8,g:[-1,0]},{t:15.25,d:.25,head:7,g:[1,-.1]},{t:16.35,d:.25,g:[-1,0],x:'sincere'},
 {t:17.80,d:.22,lean:4,head:8,g:[1,-.1],x:'delighted'},{t:18.08,d:.18,R:['r',824,752],hR:'grip',g:[.1,1]},{t:18.40,d:.40,lean:8,head:0,x:'smile',g:[1,.2],R:['r',934,642]},
 {t:19.68,d:.30,R:['r',918,716],hR:'palm',x:'delighted',g:[1,0]},{t:20.25,d:.45,L:['r',764,614],hL:'palm',R:[62,-150],hR:'rest',head:-3,x:'smile',g:[0,0]}],
d:[{t:0,d:0,lean:-12,head:-5,cr:0,L:[-105,-178],R:[-70,-178],hL:'type',hR:'type',x:'smile',g:[-1,.6]},{t:1.75,d:.35,lean:-14,L:[-60,-166],R:[30,-160],hL:'rest',hR:'rest'},
 {t:2.95,d:.22,lean:5,head:7,cr:15,L:[-60,-154],R:[58,-146],x:'surprise',g:[-1,-.8]},{t:3.70,d:.12,cr:30},{t:3.92,d:.28,lean:1,cr:0,x:'puzzled',g:[-1,-.1]},{t:4.35,d:.50,head:30,g:[-.6,-.3]},
 {t:6.22,d:.40,head:0,x:'neutral'},{t:6.90,d:.25,g:[1,0],x:'sincere'},{t:8.60,d:.25,g:[-1,.2]},{t:10.40,d:.30,head:7,g:[-1,-.9],x:'wait'},
 {t:11.20,d:.22,cr:9,lean:0,L:['r',1050,756],R:['r',1230,690],hL:'grip',hR:'grip',x:'surprise',g:[-1,0]},{t:12.68,d:.16,g:[0,-1]},{t:13.15,d:.30,cr:0,L:[-54,-142],R:[56,-140],hL:'rest',hR:'rest'},
 {t:13.62,d:.25,x:'puzzled',g:[-1,-.1]},{t:14.35,d:.22,head:8,g:[1,0]},{t:15.25,d:.25,head:-6,g:[-1,-.1]},{t:16.35,d:.25,g:[-1,.1],x:'sincere'},
 {t:18.40,d:.35,lean:-12,head:4,L:['r',908,694],hL:'grip',x:'smile',g:[-1,.1]},{t:20.25,d:.45,R:['r',1222,650],hR:'grip',head:-3,x:'glad',g:[0,0]}],
e:[{t:0,d:0,lean:-8,head:-5,cr:0,L:[-34,-184],R:[34,-180],hL:'rest',hR:'rest',x:'focus',g:[-1,.3]},{t:1.75,d:.35,lean:-13},{t:2.95,d:.25,lean:2,head:7,cr:12,x:'surprise',g:[-1,-.8]},
 {t:3.70,d:.12,cr:24},{t:3.92,d:.28,lean:0,cr:0,L:[-55,-138],R:[55,-138],x:'puzzled'},{t:4.35,d:.50,head:30,g:[-.6,-.4]},{t:6.22,d:.38,head:0,x:'focus',g:[-1,-.8]},
 {t:6.60,d:.18,R:[33,-306],hR:'grip'},{t:6.90,d:.24,R:[84,-326],hR:'point',x:'sincere',g:[-.6,0]},{t:8.05,d:.30,R:[55,-138],hR:'rest',g:[-1,0]},{t:10.40,d:.30,head:7,g:[-1,-1],x:'wait'},
 {t:11.22,d:.23,lean:-14,cr:8,L:['r',1230,690],hL:'grip',R:[35,-306],hR:'grip',x:'surprise',g:[-1,0]},{t:13.15,d:.30,cr:0,lean:-3,L:[-56,-138],R:[56,-138],hL:'rest',hR:'rest'},
 {t:13.70,d:.25,x:'focus',g:[-1,-.5]},{t:14.35,d:.22,head:-8,g:[-1,.2],x:'puzzled'},{t:15.25,d:.25,head:6,g:[-1,-.5]},{t:16.35,d:.25,g:[-1,0],x:'sincere'},
 {t:18.72,d:.38,lean:-12,L:[-182,-272],hL:'palm',x:'smile'},{t:20.25,d:.50,lean:-14,head:4,L:['r',1222,650],hL:'grip',R:[88,-304],hR:'palm',x:'glad',g:[0,0]}]};
const NODS=[['a',7.55,.45],['b',7.62,.50],['a',17.20,.42],['c',17.24,.42],['d',17.18,.42],['e',17.28,.46]];
const IDLE={breathPhase:{a:0,b:1.1,c:2.3,d:3.4,e:4.6}};
const DELAY={a:0.05,b:0.0,c:0.0,d:0.02,e:0.08};

const TREE={mount:[960,40],height:560,trunk:{v0:0,v1:130,half0:30,half1:21},
 rootsEnds:[-66,-38,4,40,68],
 tiers:[{v0:84,v1:300,hw:310,n:8,t:6.30},{v0:200,v1:400,hw:238,n:6,t:6.55},{v0:310,v1:485,hw:170,n:5,t:6.80},{v0:412,v1:560,hw:104,n:3,t:7.05}]};
const ORN=[
 [0,1,'tractor',19,'#9E2F3C','#7A2230',13],[0,2,'ball',15,'#E0A93B','#B98526',12],[0,3,'ball',13,'#F6E9D2','#CDBD9E',18],[0,4,'ball',16,'#9E2F3C','#7A2230',12],[0,5,'bearing',16,'#A9B7B5','#7B8C8C',14],[0,6,'ball',14,'#F08A32','#CC6A20',12],
 [1,0,'ball',14,'#F08A32','#CC6A20',12],[1,1,'gear',17,'#E0A93B','#B98526',12],[1,3,'ball',15,'#F6E9D2','#CDBD9E',12],[1,5,'ball',14,'#9E2F3C','#7A2230',12],
 [2,0,'ball',12,'#9E2F3C','#7A2230',10],[2,2,'ball',13,'#E0A93B','#B98526',12],[2,3,'nut',14,'#A9B7B5','#7B8C8C',11],[3,1,'ball',11,'#F08A32','#CC6A20',9]];
const BULBS={r:5.5,glowR:22,off:'#A9A58E',on:['#FFE3A0','#FFC45E','#FFEFCB'],
 rows:[[-228,128,232,132,20,9],[-168,238,170,242,16,7],[-116,344,118,346,13,6],[-62,446,64,448,9,4]]};
const STAR={R:46,ri:23,center:[960,620],points:[['#9E2F3C','c'],['#F08A32','d'],['#6FA0C4','e'],['#5E9B5A','a'],['#E0A93B','b']]};
const MANDARIN={r:20,c:'#F08A32',shade:'#CC6A20',leaf:'#5E9B5A'};
const DESK={x0:790,x1:1130,y:760,th:16,legW:12,legX:[812,1108],c:'#B9794A',shade:'#8F5836',lip:{x:1102,w:28,h:9},drawer:[830,776,110,24]};
const LAPTOP={x:902,y:698,w:116,h:62,r:7,c:'#9DB0AE',shade:'#758A8A',base:[894,756,132,5]};
const BOX={x:800,y:718,w:100,h:42,c:'#F6E9D2',shade:'#D0BF9F',ribbon:'#9E2F3C'};
const SHELF={x:92,y:642,w:200,th:12,c:'#8A5A3C',books:[[104,24,72,'#9E2F3C'],[129,20,60,'#E0A93B'],[150,26,78,'#54757A'],[177,18,66,'#F6E9D2'],[196,24,70,'#5E9B5A']],jar:[246,602,30,40,'#6FA0C4']};
const PLANT={x:1660,floor:930,pot:[-36,-70,72,70],potC:'#C06A42',potShade:'#96502F',leafC:'#3E8060',leafShade:'#2B6049',leaves:[[-58,-178,26],[-24,-218,24],[18,-226,25],[54,-184,27],[72,-134,22],[-72,-132,22]]};
const TEXT={ // v2 exact strings (deltas 76)
 winTitle:'Вайбкодинг: мы просим — ИИ пишет код', tasksTitle:'Задачи 2026', doneItems:['Отчёты','Заявки','Обновления'],
 cardTitle:'Последняя задача года!', cardItem:'Ёлка в офис', req1:'Сделай ёлку в офис',
 oldCode:['Процедура Обновить()','  Проверить();','  Установить();','КонецПроцедуры'],
 newCode:['Процедура СделатьЁлку()','  Место = "офис";','  Размер = "большой";','  Верх = "не указано";'],
 ai:'ИИ', taskLabel:'Задача:', think:['Думаю'], done:['Готово!'], reason:['В задаче','не указано,','где у ёлки верх.'], topQ:'верх?',
 pedant:['А ведь правда —','не указали.'], prompt2:['Переверни,','пожалуйста'], result:['Готово! Ёлка','стоит ровно.'],
 change:['Что перевернуть — не указано','ёлка: без изменений','офис: поворот на 180°'], check:'проверка пройдена',
 works:['Работает —','не трогай!'], starLine:['Зато до звезды —','рукой подать!'],
 gName:['Службе поддержки','и развития Битрикс24','Трактородеталь'], gBig:['С наступающим','новым'], gYear:['2027'], gYearWord:['годом!'], gWish:['Пусть всё работает —','и никто не трогает']};
const LAY={
 think2:[60,110,330,156], prompt2:[1280,190,540,226], prompt2Send:[1764,358],
 result:[60,560,520,218], resultGrow:[60,560,580,446], resultLabelBase:606, resultBases:[680,754], resultDivider:778, resultX:90,
 works:[1290,590,450,222], worksTail:[1270,522], starLine:[1280,600,580,214], starLineTail:[1158,536]};
const V2={ // revision 76: working window (C), texts (D/E/F)
 win:[280,56,1640,508], winR:24, titleBarH:64, dots:[[316,'#9E2F3C'],[346,'#E0A93B'],[376,'#1F5B4A']], dotR:9, titleCx:980, titleBase:102,
 divider:[838,140,488], wedge:[902,698,1018,698,1500,508,420,508],
 tasksTitle:[316,172], rowX:316, rowTextX:364, rowYs:[226,276,326],
 card:[304,350,514,140], cardTitle:[328,404], checkbox:[328,428,34], cardItem:[380,462],
 req:[864,138,748,140], reqX:900, reqBase:230, reqSize:72, reqSend:[1554,208], underlineY:246, underlineH:6,
 codeX:956, codeBases:[338,384,430,476], chip:[864,304,68,52],
 starts:[3.70,4.15,4.60,5.05], typeDur:0.35, fold:[5.85,6.15], fly:[5.85,6.20],
 d1:[1280,60,580,148], d1Label:[1316,110], d1Text:[1316,178], d1Under:194,
 d2:[60,110,370,174], d3:[60,60,580,330], d3Bases:[188,262,336],
 d4C:[735,76], d4Arrow:[[812,76],[916,76]], d5C:[1180,482], d5To:[992,582],
 d6:[1280,236,580,204], d6TextX:1310, d6Bases:[334,408], d6Tail:[1400,540],
 typed:[12.60,13.60], changeStarts:[18.30,18.75,19.20,19.65], changeBases:[824,872,920,974], growStart:18.10, growDur:0.16};
const GREETING=[ // v2 left-aligned left block (x 60) + v1 right block
 {k:'gName',i:0,x:76,y:622,type:'gName',c:'small',t:24.70,align:'left'},
 {k:'gName',i:1,x:76,y:686,type:'gName',c:'small',t:25.50,align:'left'},
 {k:'gName',i:2,x:76,y:750,type:'gName',c:'small',t:27.35,align:'left'},
 {k:'gBig',i:0,x:76,y:872,type:'gBig',c:'text',t:27.90,align:'left'},
 {k:'gBig',i:1,x:76,y:972,type:'gBig',c:'text',t:27.90,align:'left'},
 {k:'gYear',i:0,x:1570,y:766,type:'gYear',c:'year',t:28.40,align:'center'},
 {k:'gYearWord',i:0,x:1570,y:872,type:'gWord',c:'text',t:28.70,align:'center'},
 {k:'gWish',i:0,x:1570,y:924,type:'gSmallR',c:'small',t:29.20,align:'center'},
 {k:'gWish',i:1,x:1570,y:974,type:'gSmallR',c:'small',t:29.20,align:'center'}];
const T={ // v2 event times (seconds)
 send1:3.45,reqUnder:[1.90,3.20],sendPress:[3.45,3.55],starts:[3.70,4.15,4.60,5.05],codeEnd:[5.05,5.40],highlight:[5.35,5.50],
 fold:[5.85,6.15],fly:[5.85,6.20],doneIn:5.95,doneOut:7.70,reasonIn:7.75,reasonOut:12.40,
 tiers:[6.30,6.55,6.80,7.05],tilt:[7.70,8.20],tiltHold:10.10,headsBack:[10.10,10.50],
 d4In:8.90,d5In:9.30,d6In:10.60,d6Out:12.40,taskUnder:[10.70,11.30],clearOut:[12.25,12.40],
 type:[12.60,13.60],send2:14.10,think2:14.40,flip:15.10,
 camOut:15.10,turn:[15.25,16.85],mid:16.05,settle:17.20,mandRoll:[15.85,16.15],mandDrop:16.55,mandLand:17.05,mandRest:17.31,
 result:17.25,growStart:18.10,growDur:0.18,change:[18.30,18.75,19.20,19.65],verdict:20.75,starLine:22.35,starOut:22.35,star:24.10,lights:[24.20,24.70],
 resultOut:[22.30,22.50],worksOut:[22.15,22.30],starLineOut:[24.25,24.45],
 greetStart:24.70,freeze:32.10,chord:32.05};

// ───────────────────────────── 2. MOTION FORMULAS ─────────────────────────────
const PI2=Math.PI*2;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const S=(t,a,b)=>{const u=clamp((t-a)/(b-a));return u*u*(3-2*u);};
const Q=(t,a,b)=>{const u=clamp((t-a)/(b-a));return u*u*u*(10+u*(-15+6*u));};
const lerp=(a,b,u)=>a+(b-a)*u;
const rng=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let x=Math.imul(seed^seed>>>15,1|seed);x=x+Math.imul(x^x>>>7,61|x)^x;return((x^x>>>14)>>>0)/4294967296;};
const turn=t=>{if(t<=15.25)return 0;if(t>=17.20)return 180;const k=t-16.85;
 return 180*S(t,15.25,16.85)+(k>0?0.8*Math.exp(-8*k)*Math.sin(PI2*3.1*k)*(1-S(t,17.05,17.20)):0);};
const zoom=t=>(t<=15.10||t>=17.20)?1:Math.exp(Math.log(0.52)*(t<16.05?Q(t,15.10,16.05):1-Q(t,16.05,17.20)));
const cam=t=>({deg:turn(t),s:zoom(t)});
const spin=t=>{const u=clamp((t-15.25)/1.60);return 4*u*(1-u);};
const PEND={braid:[36,15,1.05,2.6],fringe:[20,8,2.2,4.2],badge:[30,14,1.55,2.8],cable:[24,10,1.35,3.0],orn:[26,12,1.9,2.7],leaf:[14,6,1.2,3.2]};
const pend=(kind,t,i=0)=>{const [a,b,f,z]=PEND[kind],k=Math.max(0,t-16.85),ff=f*(1+.06*Math.sin(i*2.4));
 return -turn(t)+a*spin(t-.02*(i%3))+b*Math.exp(-z*k)*Math.sin(PI2*ff*k);};
const ornSwing=(t,ti,i)=>{const k=Math.max(0,t-ti-.12);return pend('orn',t,i)+14*Math.exp(-2.5*k)*Math.sin(PI2*(1.75+.08*(i%4))*k)*(i%2?-1:1);};
const braidBead=(t,j)=>pend('braid',t-.035*j,0);
const gravityRoom=t=>{const r=turn(t)*Math.PI/180;return[Math.sin(r),Math.cos(r)];};
const unfold=(t,a)=>{const u=clamp((t-a)/.24),c=1.35;return u<=0?0:1+(c+1)*Math.pow(u-1,3)+c*Math.pow(u-1,2);};
const tipBend=t=>{const k=Math.max(0,t-13.12);return t<13.12?34*Q(t,12.76,13.04):t<14.4?34*Math.exp(-4.6*k)*Math.cos(PI2*1.7*k)*(1-S(t,14.1,14.4)):0;};
const mandarin=t=>{const x0=1040,y0=740;if(t<15.85)return{x:x0,y:y0,r:0};
 if(t<16.55){const u=S(t,15.85,16.15);return{x:x0+56*u,y:y0,r:160*u};}
 if(t<17.05){const u=(t-16.55)/.5;return{x:lerp(1096,1190,u),y:740-680*u*u,r:160+210*u};}
 if(t<17.31){const u=(t-17.05)/.26;return{x:lerp(1190,1206,u),y:60+46*4*u*(1-u),r:370+45*u};}
 const u=1-Math.pow(1-clamp((t-17.31)/.39),2);return{x:1206+9*u,y:60,r:415+26*u};};
const bez=(a,b,c,d,u)=>{const v=1-u;return v*v*v*a+3*v*v*u*b+3*v*u*u*c+u*u*u*d;};
const starPos=t=>{if(t<22.35)return null;if(t<23.36){const u=S(t,22.35,23.36);return[bez(850,856,960,960,u),bez(730,690,760,664,u)];}return[960,664-44*S(t,23.36,24.10)];};
const starHand=t=>{const p=starPos(Math.min(t,23.68));return p&&[p[0]-26,p[1]+22];};
const W=t=>S(t,24.20,24.70);
const breath=t=>1+.08*Math.sin(PI2*.22*(t-24.70))*S(t,24.70,25.70);
const bulb=(v,t)=>{const a=24.20+.36*(1-v/560);return S(t,a,a+.14)*breath(t+.18*(v/560));};
const starGlow=t=>t<24.10?0:.52*S(t,24.10,24.28)*(1+.35*Math.exp(-4*(t-24.10)))*breath(t);
const ripple=(t,x)=>t<14.85||t>15.25?0:2.2*S(t,14.85,14.95)*(1-S(t,15.15,15.25))*Math.sin(PI2*13*t+x*.7);
const SNOW=[{n:90,r:[1.4,2.4],v:42,sway:9,f:.13,a:.45},{n:58,r:[2.6,3.8],v:72,sway:15,f:.17,a:.65},{n:28,r:[4.0,5.6],v:112,sway:22,f:.21,a:.82}];
const snow=(p,L,t)=>({x:((p.x+L.sway*Math.sin(PI2*L.f*t+p.ph)+30)%1980+1980)%1980-30,y:(p.y+L.v*p.k*t)%1120-20});
const caret=t=>((t*1.0)%1)<.60;
const typed=t=>Math.round(21*clamp((t-12.60)/1.00));
const poseTime=t=>Math.min(t,32.10);
// v2: face-light pulse at each code line start (+10 %, decaying over 0.30 s)
const codePulse=t=>{let s=0;for(const st of T.starts){if(t>=st)s+=Math.max(0,1-(t-st)/0.30);}return s;};
// v1 pose cue times -> v2 (event time map B; motion speed / duration unchanged)
const mapPose=v=>{if(v<1.70)return v;if(v<1.80)return v+1.70;if(v<2.60)return v+1.75;if(v<6.20)return v+3.35;if(v<6.30)return v+3.88;if(v<8.40)return v+3.90;if(v<15.50)return v+4.00;return v+4.50;};
for(const id of ['a','b','c','d','e']){
 for(const r of POSES[id])r.t=mapPose(r.t);
 for(let i=0;i<BLINK.times[id].length;i++)BLINK.times[id][i]=mapPose(BLINK.times[id][i]);
}
for(const n of NODS)n[1]=mapPose(n[1]);

// ───────────────────────────── 3. COLOUR / PATH HELPERS ─────────────────────────────
function hexRgb(h){const n=parseInt(h.slice(1),16);return[(n>>16)&255,(n>>8)&255,n&255];}
function rgbHex(r,g,b){const c=v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0');return'#'+c(r)+c(g)+c(b);}
function mix(c1,c2,u){if(u<=0)return c1;if(u>=1)return c2;const a=hexRgb(c1),b=hexRgb(c2);return rgbHex(lerp(a[0],b[0],u),lerp(a[1],b[1],u),lerp(a[2],b[2],u));}
function shadeC(c,amt){return mix(c,'#06161C',amt);}
function rgba(c,a){const [r,g,b]=hexRgb(c);return`rgba(${r},${g},${b},${a})`;}
function rrAdd(ctx,x,y,w,h,r){const q=Array.isArray(r)?r:[r,r,r,r];
 ctx.moveTo(x+q[0],y);ctx.lineTo(x+w-q[1],y);ctx.arcTo(x+w,y,x+w,y+q[1],q[1]);
 ctx.lineTo(x+w,y+h-q[2]);ctx.arcTo(x+w,y+h,x+w-q[2],y+h,q[2]);
 ctx.lineTo(x+q[3],y+h);ctx.arcTo(x,y+h,x,y+h-q[3],q[3]);
 ctx.lineTo(x,y+q[0]);ctx.arcTo(x,y,x+q[0],y,q[0]);ctx.closePath();}
function rr(ctx,x,y,w,h,r){ctx.beginPath();rrAdd(ctx,x,y,w,h,r);}
function circ(ctx,x,y,r){ctx.beginPath();ctx.arc(x,y,r,0,PI2);}
function ell(ctx,x,y,rx,ry,rot=0){ctx.beginPath();ctx.ellipse(x,y,Math.max(0.01,rx),Math.max(0.01,ry),rot,0,PI2);}
function R2(deg){return deg*Math.PI/180;}

// ───────────────────────────── 4. SEEDED ARRAYS (BUILT ONCE ON LOAD) ─────────────────────────────
const SNOW_P=SNOW.map((L,li)=>{const r=rng(SEED.snow+li*7);const arr=[];for(let i=0;i<L.n;i++)arr.push({x:r()*1980,y:r()*1120,k:.85+.3*r(),ph:r()*PI2,rr:r()});return arr;});
const WALL_MARKS=(()=>{const r=rng(SEED.roofs+1);const a=[];for(let i=0;i<24;i++)a.push({x:r()*(1920-230),y:530+r()*270,len:90+r()*130,th:8+r()*4});return a;})();
const TIER_NEEDLES=TREE.tiers.map((tr,ti)=>{const r=rng(SEED.ornaments+ti*13+5);const a=[];const n=6+Math.floor(r()*4);for(let i=0;i<n;i++){const side=i%2?1:-1;const x=side*(30+r()*(tr.hw-50));const v=lerp(tr.v0+26,tr.v1-18,r());const len=16+r()*14;const ang=(side)*R2(0.45+r()*0.5);a.push({x,v,dx:Math.sin(ang)*len,dy:Math.cos(ang)*len,len});}return a;});
const ORN_DETAIL=(()=>{const r=rng(SEED.ornaments);const a=[];for(let i=0;i<ORN.length;i++)a.push({ph:r(),a:r(),b:r()});return a;})();
const CURLS_D=(()=>{const r=rng(SEED.ornaments+77);const a=[];for(let i=0;i<11;i++){const ang=R2(lerp(150,390,i/10));a.push({x:Math.cos(ang)*(37+r()*4),y:Math.sin(ang)*(39+r()*4)-2,r:13+r()*5});}return a;})();
// grain sprite
const GRAIN_CANVAS=(()=>{const w=GRAIN.w,h=GRAIN.h;const cv=document.createElement('canvas');cv.width=w;cv.height=h;const g=cv.getContext('2d');
 const img=g.createImageData(w,h);const d=img.data;const r=rng(GRAIN.seed);
 const gw=Math.ceil(w/3)+2,gh=Math.ceil(h/3)+2;const n2=new Float32Array(gw*gh);for(let i=0;i<n2.length;i++)n2[i]=r()*2-1;
 for(let y=0;y<h;y++){const cy=y/3,iy=Math.floor(cy),fy=cy-iy;
  for(let x=0;x<w;x++){const cx=x/3,ix=Math.floor(cx),fx=cx-ix;
   const a=n2[iy*gw+ix]*(1-fx)+n2[iy*gw+ix+1]*fx, b=n2[(iy+1)*gw+ix]*(1-fx)+n2[(iy+1)*gw+ix+1]*fx;
   const v=(r()*2-1)*0.65+(a*(1-fy)+b*fy)*0.35;
   const o=(y*w+x)*4;
   if(v>=0){d[o]=255;d[o+1]=255;d[o+2]=255;}else{d[o]=11;d[o+1]=32;d[o+2]=40;}
   d[o+3]=Math.min(255,Math.abs(v)*GRAIN.a*255*1.0);
  }}
 g.putImageData(img,0,0);return cv;})();

// ───────────────────────────── 5. TEXT HELPERS ─────────────────────────────
function fontStr(cls,size){const ty=TYPE[cls];return `${FONT.weight} ${size}px ${ty.f==='mono'?FONT.mono:FONT.sans}`;}
function setFont(ctx,cls,size){const ty=TYPE[cls];ctx.font=fontStr(cls,size);ctx.letterSpacing=(ty.tr||0)+'px';}
function fitSize(ctx,lines,cls,maxW){const ty=TYPE[cls];let s=ty.s;setFont(ctx,cls,s);
 let w=0;for(const l of lines)w=Math.max(w,ctx.measureText(l).width);
 while(w>maxW&&s-1>=ty.min){s-=1;setFont(ctx,cls,s);w=0;for(const l of lines)w=Math.max(w,ctx.measureText(l).width);}
 return s;}
function text(ctx,str,x,y,cls,size,col,align='left'){setFont(ctx,cls,size);ctx.fillStyle=col;ctx.textAlign=align;ctx.textBaseline='alphabetic';ctx.fillText(str,x,y);ctx.letterSpacing='0px';ctx.textAlign='left';}
function measure(ctx,str,cls,size){setFont(ctx,cls,size);const w=ctx.measureText(str).width;ctx.letterSpacing='0px';return w;}

// ───────────────────────────── 6. OUTSIDE (FIXED SCREEN SPACE) ─────────────────────────────
function drawOutside(ctx,t){
 ctx.fillStyle=OUT.sky[0].c;ctx.fillRect(0,0,1920,1080);
 for(let b=1;b<3;b++){const y0=OUT.sky[b].y;ctx.fillStyle=OUT.sky[b].c;ctx.beginPath();ctx.moveTo(0,1080);
  for(let x=0;x<=1920;x+=20)ctx.lineTo(x,y0+18*Math.sin(x/310+(b-1)));
  ctx.lineTo(1920,1080);ctx.closePath();ctx.fill();}
 // moon
 const m=OUT.moon;
 const hg=ctx.createRadialGradient(m.x,m.y,m.r*0.6,m.x,m.y,m.halo.r);hg.addColorStop(0,rgba(m.c,m.halo.a));hg.addColorStop(1,rgba(m.c,0));
 ctx.fillStyle=hg;circ(ctx,m.x,m.y,m.halo.r);ctx.fill();
 ctx.fillStyle=m.c;circ(ctx,m.x,m.y,m.r);ctx.fill();
 ctx.save();circ(ctx,m.x,m.y,m.r);ctx.clip();ctx.fillStyle=m.shade.c;circ(ctx,m.x+m.shade.dx,m.y+m.shade.dy,m.shade.r);ctx.fill();ctx.restore();
 // roofs
 OUT.roofs.forEach((r,i)=>{const [x,w,top,type,lit]=r;
  if(type==='gable'){
   ctx.fillStyle=OUT.roofFront;ctx.beginPath();ctx.moveTo(x-8,top+10);ctx.lineTo(x+w/2,top-34);ctx.lineTo(x+w+8,top+10);ctx.closePath();ctx.fill();
   ctx.fillStyle=OUT.roofBack;ctx.fillRect(x,top+10,w,1080-top-10);
   if(i%2===0){ctx.fillStyle=OUT.roofBack;ctx.fillRect(x+w*0.66,top-52,16,26);ctx.fillStyle=OUT.roofSnow;ctx.fillRect(x+w*0.66-2,top-56,20,6);}
   ctx.strokeStyle=OUT.roofSnow;ctx.lineWidth=OUT.roofSnowH;ctx.lineJoin='round';ctx.lineCap='round';
   ctx.beginPath();ctx.moveTo(x-8,top+10);ctx.lineTo(x+w/2,top-34);ctx.lineTo(x+w+8,top+10);ctx.stroke();
   ctx.fillStyle=OUT.roofFront;ctx.beginPath();ctx.moveTo(x+2,top+14);ctx.lineTo(x+w/2,top-24);ctx.lineTo(x+w-2,top+14);ctx.closePath();ctx.fill();
  }else{
   ctx.fillStyle=OUT.roofBack;ctx.fillRect(x,top+7,w,1080-top-7);
   ctx.fillStyle=OUT.roofSnow;rr(ctx,x-1,top-2,w+2,OUT.roofSnowH+2,4);ctx.fill();
  }
  for(let k=0;k<lit;k++){const wx=x+w/2-(lit*20)/2+4+k*20,wy=type==='gable'?top+22:top+26;
   ctx.fillStyle=rgba(OUT.lit.c,OUT.lit.a);rr(ctx,wx,wy,OUT.lit.w,OUT.lit.h,2);ctx.fill();}
 });
 // snow
 for(let li=0;li<SNOW.length;li++){const L=SNOW[li];const pts=SNOW_P[li];
  ctx.fillStyle=`rgba(238,243,236,${L.a})`;ctx.beginPath();
  for(const p of pts){const q=snow(p,L,t);const rad=lerp(L.r[0],L.r[1],p.rr);ctx.moveTo(q.x+rad,q.y);ctx.arc(q.x,q.y,rad,0,PI2);}
  ctx.fill();}
}

// ───────────────────────────── 7. ROOM: WALL, WINDOWS, SHELF, PLANT ─────────────────────────────
function wallPath(ctx){const [ix0,iy0,ix1,iy1]=ROOM.inner;ctx.beginPath();ctx.rect(ix0,iy0,ix1-ix0,iy1-iy0);
 for(const w of ROOM.windows){const [x0,y0,x1,y1]=w.open;rrAdd(ctx,x0,y0,x1-x0,y1-y0,ROOM.window.radius);}
 ctx.closePath();}

function drawRoomShell(ctx,t,wt){
 const wallCol=mix(PAL.wall,PAL.wallWarm,wt);
 const wallShadeCol=mix(PAL.wallShade,shadeC(PAL.wallWarm,0.12),wt);
 const [ox0,oy0,ox1,oy1]=ROOM.outer,[ix0,iy0,ix1,iy1]=ROOM.inner;
 // wall with window holes (evenodd)
 ctx.save();
 wallPath(ctx);ctx.fillStyle=wallCol;ctx.fill('evenodd');
 ctx.clip('evenodd');
 ctx.fillStyle=wallShadeCol;
 for(const m of WALL_MARKS){rr(ctx,m.x,m.y,m.len,m.th,m.th/2);ctx.fill();}
 // wall band
 ctx.fillStyle=mix(PAL.wallShade,shadeC(PAL.wallWarm,0.14),wt);ctx.fillRect(0,ROOM.wallBand.y,1920,ROOM.wallBand.h);
 ctx.restore();
 // skirting
 ctx.fillStyle=mix(ROOM.skirting.c,'#3A6662',wt);ctx.fillRect(0,ROOM.skirting.y,1920,ROOM.skirting.h);
 // ceiling lip
 ctx.fillStyle=mix(ROOM.ceiling.c,'#346660',wt);ctx.fillRect(0,ROOM.ceiling.y,1920,ROOM.ceiling.lipH);
 // floor
 ctx.fillStyle=ROOM.floor.c;ctx.fillRect(0,ROOM.floor.y,1920,ROOM.floor.h);
 ctx.fillStyle=rgba(ROOM.floor.shade,0.75);ctx.fillRect(0,ROOM.floor.y,1920,5);
 ctx.fillStyle=ROOM.floor.shade;for(const jx of ROOM.floor.jointsX)ctx.fillRect(jx-1.5,ROOM.floor.y+3,ROOM.floor.jointW,ROOM.floor.h-3);
 // slab: outer minus inner
 ctx.save();ctx.beginPath();ctx.rect(ox0,oy0,ox1-ox0,oy1-oy0);
 ctx.rect(ix0,iy0,ix1-ix0,iy1-iy0);ctx.rect(ix0,ROOM.floor.y,ix1-ix0,oy1-ROOM.floor.y);
 ctx.fillStyle=ROOM.slab.c;ctx.fill('evenodd');
 ctx.fillStyle=ROOM.slab.c;ctx.fillRect(ix0,ROOM.floor.y+ROOM.floor.h,ix1-ix0,ROOM.joists.y-ROOM.floor.y-ROOM.floor.h+40);
 ctx.restore();
 ctx.fillStyle=ROOM.slab.c;ctx.fillRect(ox0,oy0,ix0-ox0,oy1-oy0);ctx.fillRect(ix1,oy0,ox1-ix1,oy1-oy0);
 ctx.fillRect(ix0,oy0,ix1-ix0,iy0-oy0);ctx.fillRect(ox0,oy1-(oy1-ROOM.joists.y),ox1-ox0,oy1-ROOM.joists.y);
 // joists rhythm
 ctx.fillStyle=ROOM.joists.c;
 for(let x=ROOM.joists.x0;x<ix1;x+=ROOM.joists.step){rr(ctx,x,ROOM.joists.y,ROOM.joists.w,ROOM.joists.h,4);ctx.fill();}
 // slab edge
 ctx.strokeStyle=ROOM.slab.edge;ctx.lineWidth=ROOM.slab.edgeW;ctx.strokeRect(ox0,oy0,ox1-ox0,oy1-oy0);
 // window frames, glazing bars, sills
 const wc=mix(ROOM.window.c,'#E6D2B0',wt*0.5),ws=mix(ROOM.window.shade,'#B8A283',wt*0.5);
 for(const w of ROOM.windows){const [x0,y0,x1,y1]=w.open,f=12;
  // sill
  ctx.fillStyle=ws;rr(ctx,x0-ROOM.window.sill.over,y1+f,x1-x0+ROOM.window.sill.over*2,ROOM.window.sill.h,3);ctx.fill();
  ctx.fillStyle=wc;rr(ctx,x0-ROOM.window.sill.over,y1+f,x1-x0+ROOM.window.sill.over*2,ROOM.window.sill.h-5,3);ctx.fill();
  // frame ring
  ctx.beginPath();rrAdd(ctx,x0-f,y0-f,x1-x0+2*f,y1-y0+2*f,ROOM.window.radius+f);rrAdd(ctx,x0,y0,x1-x0,y1-y0,ROOM.window.radius);
  ctx.fillStyle=wc;ctx.fill('evenodd');
  // frame shade: inner right/bottom edge
  ctx.save();ctx.beginPath();rrAdd(ctx,x0-f,y0-f,x1-x0+2*f,y1-y0+2*f,ROOM.window.radius+f);rrAdd(ctx,x0,y0,x1-x0,y1-y0,ROOM.window.radius);ctx.clip('evenodd');
  ctx.fillStyle=ws;ctx.fillRect(x1-2,y0-f,f+4,y1-y0+2*f+4);ctx.fillRect(x0-f,y1-2,x1-x0+2*f+4,f+6);
  ctx.restore();
  // glazing bar 6px, 26px inside upper edge
  ctx.fillStyle='#234A55';ctx.fillRect(x0+2,y0+26-3,x1-x0-4,6);
  // glass tint over hole
  ctx.fillStyle=rgba('#78AAB4',0.05);rr(ctx,x0,y0,x1-x0,y1-y0,ROOM.window.radius);ctx.fill();
 }
}

function drawShelf(ctx){
 const sh=SHELF;const px=sh.x,py=sh.y,th=sh.th;
 // brackets
 ctx.fillStyle=shadeC(sh.c,0.25);
 ctx.beginPath();ctx.moveTo(px+16,py+th);ctx.lineTo(px+16,py+th+22);ctx.lineTo(px+34,py+th);ctx.closePath();ctx.fill();
 ctx.beginPath();ctx.moveTo(px+sh.w-16,py+th);ctx.lineTo(px+sh.w-16,py+th+22);ctx.lineTo(px+sh.w-34,py+th);ctx.closePath();ctx.fill();
 // books
 for(const [bx,bw,bh,col] of sh.books){ctx.fillStyle=col;rr(ctx,bx,py-bh,bw,bh,[4,4,0,0]);ctx.fill();
  ctx.fillStyle=rgba('#06161C',0.16);ctx.fillRect(bx+bw-4,py-bh+3,4,bh-3);}
 // jar
 const [jx,jy,jw,jh,jc]=sh.jar;ctx.fillStyle=jc;rr(ctx,jx,jy,jw,jh,[5,5,3,3]);ctx.fill();
 ctx.fillStyle=rgba('#0B2028',0.22);ctx.fillRect(jx+jw-7,jy+4,7,jh-7);ctx.fillStyle='#D9CDB2';rr(ctx,jx-2,jy-6,jw+4,8,3);ctx.fill();
 // plank
 ctx.fillStyle=sh.c;rr(ctx,px,py,sh.w,th,3);ctx.fill();
 ctx.fillStyle=shadeC(sh.c,0.25);ctx.fillRect(px+2,py+th-4,sh.w-4,4);
 // end stops
 ctx.fillStyle=shadeC(sh.c,0.18);rr(ctx,px+8,py-16,6,16,2);ctx.fill();rr(ctx,px+sh.books[sh.books.length-1][0]+sh.books[sh.books.length-1][1]+2,py-16,6,16,2);ctx.fill();
}

function drawPlant(ctx,t){
 const P=PLANT;ctx.save();ctx.translate(P.x,P.floor);
 const g=gravityRoom(t);
 P.leaves.forEach((lv,i)=>{const [tx,ty,w]=lv;
  const sway=Math.sin(PI2*1.1*(t-0.07*i))*(0.25+0.1*i);
  const bendMag=24*(0.8+0.2*sway);
  const bx=g[0]*bendMag,bY=g[1]*bendMag;
  const ex=tx+bx,ey=ty+bY;
  const dx=ex,dy=ey+72;const L=Math.hypot(dx,dy);const nx=-dy/L,ny=dx/L;
  const c1x=dx*0.30+nx*w,c1y=dy*0.30+ny*w-72;
  const c2x=dx*0.72+nx*w*0.9+bx*0.35,c2y=dy*0.72+ny*w*0.9-72+bY*0.35;
  ctx.fillStyle=i%2?P.leafShade:P.leafC;
  ctx.beginPath();ctx.moveTo(0,-72);
  ctx.quadraticCurveTo(c1x,c1y,c2x,c2y);ctx.quadraticCurveTo(dx*0.72-nx*w*0.5+bx*0.35,dy*0.72-ny*w*0.5-72+bY*0.35,ex,ey);
  ctx.quadraticCurveTo(dx*0.45-nx*w*0.55,dy*0.45-ny*w*0.55-72,0,-72);ctx.closePath();ctx.fill();
  // mid vein
  ctx.strokeStyle=rgba('#1F4A3A',0.35);ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(0,-72);ctx.quadraticCurveTo(c1x*0.5,c1y*0.5,(ex)*0.96,(ey)*0.96);ctx.stroke();
 });
 // pot
 const [px,py,pw,ph]=P.pot;
 ctx.fillStyle=P.potC;ctx.beginPath();ctx.moveTo(px-4,-72);ctx.lineTo(px+pw+4,-72);ctx.lineTo(px+pw-8,0);ctx.lineTo(px+8,0);ctx.closePath();ctx.fill();
 ctx.save();ctx.clip();ctx.fillStyle=P.potShade;ctx.fillRect(px+pw*0.55,-80,px+pw,90);ctx.restore();
 ctx.fillStyle=P.potShade;rr(ctx,px-4,-78,pw+8,10,4);ctx.fill();
 ctx.fillStyle='#3A2A22';ell(ctx,0,-72,pw/2-1,4);ctx.fill();
 ctx.restore();
}

// ───────────────────────────── 8. TREE ─────────────────────────────
function tierPath(tier,t,bend,offX=0,offY=0,hwOverride=0){
 const u=unfold(t,tier.t);const sy=Math.max(0.0001,u),sx=0.35+0.65*u;
 const v0=tier.v0,v1=tier.v1;const hw=hwOverride||tier.hw;
 const tb=tipBend(t);
 const P=(x,v)=>{let X=x*sx;let V=v0+(v-v0)*sy;if(V>412){const k=(V-412)/148;X+=tb*k*k;}return[X+offX,V+offY];};
 const p=new Path2D();
 const apex=P(0,v1);
 p.moveTo(apex[0],apex[1]);
 const c1=P(hw*.36,v0+(v1-v0)*.40),r=P(hw,v0+4);
 p.quadraticCurveTo(c1[0],c1[1],r[0],r[1]);
 const n=tier.n,step=2*hw/n;
 for(let k=0;k<n;k++){const xR=hw-k*step,xL=xR-step,xM=(xR+xL)/2;
  const c=P(xM,v0-24),e=P(xL,v0+4);p.quadraticCurveTo(c[0],c[1],e[0],e[1]);}
 const c2=P(-hw*.36,v0+(v1-v0)*.40);
 p.quadraticCurveTo(c2[0],c2[1],apex[0],apex[1]);
 p.closePath();return p;
}
function tierPoint(tier,t,x,v,offY=0){
 const u=unfold(t,tier.t);const sy=u,sx=0.35+0.65*u;const v0=tier.v0;
 let X=x*sx,V=v0+(v-v0)*sy+offY;
 if(V>412){const k=(V-412)/148;X+=tipBend(t)*k*k;}
 return[X,V];
}

function drawTree(ctx,t,sil,tLive){
 const tG=tLive===undefined?t:tLive; // live clock for bulb breathing (not frozen at 25.0)
 const bend=tipBend(t);
 if(!sil){
  // trunk scale from ceiling
  const ts=Q(t,6.23,6.37);if(ts<=0.001)return;
  ctx.save();ctx.translate(960,40);
  // roots + trunk inside scale
  ctx.save();ctx.scale(1,ts);
  // roots
  const ends=TREE.rootsEnds;
  ctx.fillStyle=PAL.trunk;
  ends.forEach((xe,i)=>{const bx=(i-2)*10,bv=26+Math.abs(i-2)*3;
   ctx.beginPath();ctx.moveTo(bx-7,bv);ctx.quadraticCurveTo(bx+(xe-bx)*0.45,bv*0.5,xe-3.5,0);
   ctx.lineTo(xe+3.5,0);ctx.quadraticCurveTo(bx+(xe-bx)*0.45+6,bv*0.6,bx+7,bv);ctx.closePath();ctx.fill();});
  // trunk trapezoid
  ctx.beginPath();ctx.moveTo(-TREE.trunk.half0+4,-2);ctx.lineTo(TREE.trunk.half0-4,-2);
  ctx.quadraticCurveTo(TREE.trunk.half1+2,100,TREE.trunk.half1,TREE.trunk.v1);
  ctx.lineTo(-TREE.trunk.half1,TREE.trunk.v1);ctx.quadraticCurveTo(-TREE.trunk.half1-2,100,-TREE.trunk.half0+4,-2);
  ctx.closePath();ctx.fill();
  ctx.save();ctx.clip();ctx.fillStyle=PAL.trunkShade;ctx.fillRect(8,-4,40,140);ctx.restore();
  ctx.restore();
  // tiers
  for(let i=0;i<TREE.tiers.length;i++){
   const tier=TREE.tiers[i];const u=unfold(t,tier.t);if(u<=0.0005)continue;
   const path=tierPath(tier,t,bend);
   ctx.fillStyle=PAL.spruce;ctx.fill(path);
   ctx.save();ctx.clip(path);
   // dark crescent under the previous tier
   if(i>0){const prev=TREE.tiers[i-1];if(unfold(t,prev.t)>0.2){ctx.fillStyle=PAL.spruceDark;ctx.fill(tierPath(prev,t,bend,0,12));}}
   // light shape on left half, inset
   const inset=tierPath(tier,t,bend,12,8);
   ctx.save();ctx.clip(inset);ctx.fillStyle=PAL.spruceLight;ctx.fillRect(-tier.hw-20,tier.v0-60,tier.hw-4+20,tier.v1-tier.v0+140);ctx.restore();
   // dry-brush needles
   ctx.lineCap='round';ctx.lineWidth=4;
   for(const nd of TIER_NEEDLES[i]){const a=tierPoint(tier,t,nd.x,nd.v),b=tierPoint(tier,t,nd.x+nd.dx,nd.v+nd.dy);
    ctx.strokeStyle=nd.x<0?rgba(PAL.spruceDark,0.75):rgba(PAL.spruceLight,0.8);
    ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();}
   ctx.restore();
   // soft rounded edge
   ctx.strokeStyle=PAL.spruce;ctx.lineWidth=6;ctx.lineJoin='round';ctx.stroke(path);
  }
  // ornaments
  ORN.forEach((o,idx)=>{const [ti,k,kind,rad,col,sh,strLen]=o;const tier=TREE.tiers[ti];const u=unfold(t,tier.t);if(u<=0.02)return;
   const x=(-1+(2*k+1)/tier.n)*tier.hw;const v=tier.v0-10; // scallop tip pre-transform
   const tip=tierPoint(tier,t,x,v);
   const ang=ornSwing(t,tier.t,idx);const dir=[-Math.sin(R2(ang)),Math.cos(R2(ang))];
   const a0=[tip[0],tip[1]];
   const c=[a0[0]+dir[0]*(strLen+rad),a0[1]+dir[1]*(strLen+rad)];
   // string
   ctx.strokeStyle='rgba(232,220,196,0.85)';ctx.lineWidth=STROKE.string;ctx.beginPath();ctx.moveTo(a0[0],a0[1]);ctx.lineTo(c[0],c[1]);ctx.stroke();
   ctx.save();ctx.translate(c[0],c[1]);ctx.rotate(R2(ang));
   drawOrnament(ctx,kind,rad,col,sh,ORN_DETAIL[idx]);
   ctx.restore();
  });
  // bulbs & wires (per tier garland, transformed with its tier)
  BULBS.rows.forEach((row,ti)=>{const tier=TREE.tiers[ti];const u=unfold(t,tier.t);if(u<=0.02)return;
   const [x0,v0,x1,v1,sag,cnt]=row;const mx=(x0+x1)/2,mv=(v0+v1)/2-2*sag;
   const P=(x,v)=>tierPoint(tier,t,x,v);
   ctx.strokeStyle=PAL.spruceDark;ctx.lineWidth=2.5;ctx.lineCap='round';
   ctx.beginPath();const p0=P(x0,v0);ctx.moveTo(p0[0],p0[1]);
   const pc=P(mx,mv),p1=P(x1,v1);ctx.quadraticCurveTo(pc[0],pc[1],p1[0],p1[1]);ctx.stroke();
   for(let i=0;i<cnt;i++){const q=(i+0.5)/cnt;const bx=bez(x0,mx,mx,x1,q),bv=bez(v0,mv,mv,v1,q);
    const pt=P(bx,bv);const lv=bulb(bv,tG);
    const X=pt[0],Y=pt[1];
    if(lv>0.01){const gg=ctx.createRadialGradient(X,Y,0,X,Y,BULBS.glowR);const oc=mix(BULBS.on[0],BULBS.on[2],i%3/2);
     gg.addColorStop(0,rgba(oc,0.55*lv));gg.addColorStop(1,rgba(oc,0));ctx.fillStyle=gg;circ(ctx,X,Y,BULBS.glowR);ctx.fill();}
    ctx.fillStyle=mix(BULBS.off,mix(BULBS.on[0],BULBS.on[1],0.5),clamp(lv));
    circ(ctx,X,Y,BULBS.r);ctx.fill();
   }
  });
  ctx.restore();
  return;
 }
 // silhouette (wall shadow): offset +16,+10, wallShade alpha 0.55
 const ts=Q(t,6.23,6.37);if(ts<=0.001)return;
 ctx.save();ctx.translate(960+16,40+10);ctx.globalAlpha=0.55;ctx.fillStyle=PAL.wallShade;
 ctx.save();ctx.scale(1,ts);
 ctx.beginPath();ctx.moveTo(-26,-2);ctx.lineTo(26,-2);ctx.quadraticCurveTo(23,100,21,130);ctx.lineTo(-21,130);ctx.quadraticCurveTo(-23,100,-26,-2);ctx.closePath();ctx.fill();
 TREE.rootsEnds.forEach((xe,i)=>{const bx=(i-2)*10,bv=26;
  ctx.beginPath();ctx.moveTo(bx-7,bv);ctx.lineTo(xe-3.5,0);ctx.lineTo(xe+3.5,0);ctx.lineTo(bx+7,bv);ctx.closePath();ctx.fill();});
 ctx.restore();
 for(let i=0;i<TREE.tiers.length;i++){const tier=TREE.tiers[i];if(unfold(t,tier.t)<=0.0005)continue;ctx.fill(tierPath(tier,t,bend));}
 ctx.restore();
}

function drawOrnament(ctx,kind,r,col,sh,d){
 ctx.save();
 // shading helper: base shape then clip + offset shade circle
 if(kind==='ball'){
  ctx.fillStyle=col;circ(ctx,0,0,r);ctx.fill();
  ctx.save();circ(ctx,0,0,r);ctx.clip();ctx.fillStyle=sh;circ(ctx,r*0.30,r*0.32,r*0.95);ctx.fill();ctx.restore();
  // cream cap
  ctx.fillStyle=PAL.cream;rr(ctx,-r*0.32,-r-2,r*0.64,r*0.34,2);ctx.fill();
 }else if(kind==='gear'){
  const n=8,ro=r,ri=r*0.76;const p=new Path2D();
  for(let i=0;i<n;i++){const a=i*PI2/n;const w=PI2/n;
   const pts=[[ri,a-w*0.30],[ri,a-w*0.20],[ro,a-w*0.13],[ro,a+w*0.13],[ri,a+w*0.20],[ri,a+w*0.30]];
   pts.forEach(([rr2,aa],j)=>{const x=Math.cos(aa)*rr2,y=Math.sin(aa)*rr2;if(i===0&&j===0)p.moveTo(x,y);else p.lineTo(x,y);});}
  p.closePath();p.arc(0,0,r*0.34,0,PI2,true);
  ctx.fillStyle=col;ctx.fill(p,'evenodd');
  ctx.save();ctx.clip(p,'evenodd');ctx.fillStyle=sh;circ(ctx,r*0.28,r*0.30,r);ctx.fill();ctx.restore();
 }else if(kind==='nut'){
  const p=new Path2D();for(let i=0;i<6;i++){const a=i*PI2/6+PI2/12;const x=Math.cos(a)*r,y=Math.sin(a)*r;if(i===0)p.moveTo(x,y);else p.lineTo(x,y);}p.closePath();
  p.arc(0,0,r*0.48,0,PI2,true);
  ctx.fillStyle=col;ctx.fill(p,'evenodd');
  // one lighter face
  ctx.fillStyle='rgba(255,255,255,0.16)';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(Math.cos(-PI2/12)*r,Math.sin(-PI2/12)*r);ctx.lineTo(Math.cos(PI2/12)*r,Math.sin(PI2/12)*r);ctx.closePath();ctx.fill();
  ctx.save();ctx.clip(p,'evenodd');ctx.fillStyle=rgba(sh,0.55);circ(ctx,r*0.3,r*0.34,r);ctx.fill();ctx.restore();
 }else if(kind==='bearing'){
  ctx.fillStyle=col;ctx.beginPath();ctx.arc(0,0,r,0,PI2);ctx.arc(0,0,r*0.62,0,PI2,true);ctx.fill('evenodd');
  ctx.save();ctx.beginPath();ctx.arc(0,0,r,0,PI2);ctx.arc(0,0,r*0.62,0,PI2,true);ctx.clip('evenodd');ctx.fillStyle=sh;ctx.fillRect(-r,-r,r*2,r*1.05);ctx.restore();
  for(let i=0;i<8;i++){const a=i*PI2/8;const x=Math.cos(a)*r*0.81,y=Math.sin(a)*r*0.81;
   ctx.fillStyle=sh;circ(ctx,x+1,y+1.5,r*0.12);ctx.fill();ctx.fillStyle=col;circ(ctx,x,y,r*0.12);ctx.fill();}
  ctx.fillStyle=col;ctx.beginPath();ctx.arc(0,0,r*0.50,0,PI2);ctx.arc(0,0,r*0.32,0,PI2,true);ctx.fill('evenodd');
 }else if(kind==='tractor'){
  const s=r/19;
  ctx.scale(s,s);
  // body/bonnet (side silhouette 40x28)
  ctx.fillStyle=col;
  rr(ctx,-20,-4,22,12,4);ctx.fill(); // bonnet
  rr(ctx,-6,-16,18,20,3);ctx.fill(); // cab
  rr(ctx,-14,-14,8,10,2);ctx.fill(); // rear cab back
  ctx.fillRect(14,-8,3,7); // exhaust
  ctx.fillStyle=PAL.cream;rr(ctx,-2,-13,10,8,2);ctx.fill(); // cab window
  // wheels
  ctx.fillStyle=PAL.ink;circ(ctx,-10,8,10);ctx.fill();circ(ctx,13,10,6);ctx.fill();
  ctx.fillStyle=PAL.cream;circ(ctx,-10,8,4.5);ctx.fill();circ(ctx,13,10,2.8);ctx.fill();
  ctx.fillStyle=col;circ(ctx,-10,8,1.8);ctx.fill();
  ctx.fillStyle=sh;ctx.fillRect(-20,2,22,2);
 }
 ctx.restore();
}

// ───────────────────────────── 9. CHARACTERS ─────────────────────────────
function poseAt(id,t){
 const rows=POSES[id],P=PEOPLE[id];
 const toLocal=v=>(v[0]==='r')?[(v[1]-P.x)/P.k,(v[2]-930)/P.k]:[v[0],v[1]];
 let st=null;
 for(const r of rows){
  if(r.t>t)break;
  if(!st){st={lean:r.lean,head:r.head,cr:r.cr,x:r.x,g:r.g.slice(),hL:r.hL,hR:r.hR,L:toLocal(r.L),R:toLocal(r.R)};st._L=st.L.slice();st._R=st.R.slice();continue;}
  const u=r.d>0?Q(t,r.t,r.t+r.d):1;
  if('lean' in r)st.lean=lerp(st.lean,r.lean,u);
  if('head' in r)st.head=lerp(st.head,r.head,u);
  if('cr' in r)st.cr=lerp(st.cr,r.cr,u);
  if('g' in r){st.g[0]=lerp(st.g[0],r.g[0],u);st.g[1]=lerp(st.g[1],r.g[1],u);}
  if('L' in r){const q=toLocal(r.L);st.L=[lerp(st.L[0],q[0],u),lerp(st.L[1],q[1],u)];}
  if('R' in r){const q=toLocal(r.R);st.R=[lerp(st.R[0],q[0],u),lerp(st.R[1],q[1],u)];}
  if('hL' in r&&u>=0.5)st.hL=r.hL;
  if('hR' in r&&u>=0.5)st.hR=r.hR;
  if('x' in r&&u>=0.5)st.x=r.x;
 }
 return st;
}
function talkOpen(id,t){let o=0;for(const [who,s,e] of TALK){if(who!==id)continue;const edge=S(t,s,s+0.06)*(1-S(t,e-0.08,e));const k=t-s;o=Math.max(o,10*edge*(0.25+0.75*Math.abs(Math.sin(PI2*2.35*k+0.7*Math.sin(5.1*k)))));}return o;}
function blinkAmt(id,t){const ts=BLINK.times[id];for(const tb of ts){const u=(t-tb)/BLINK.dur;if(u>=0&&u<=1)return Math.pow(Math.sin(Math.PI*u),0.8);}return 0;}
function getState(id,t){
 const P=PEOPLE[id],dl=DELAY[id]||0;
 const tp=Math.max(0,t-dl);
 const st=poseAt(id,tp);
 const stH=poseAt(id,t);st.head=stH.head; // shared head tilt: exactly simultaneous
 // override: c.R holds the star 22.35–23.68 (actual time; star placed 24.10)
 if(id==='c'&&t>=22.35&&t<23.68){const h=starHand(t);st.R=[(h[0]-P.x)/P.k,(h[1]-930)/P.k];st.hR='grip';}
 // idle: typing (d 0.20–1.60; c 12.60–13.60, v2 E1)
 if(id==='d'){const env=S(t,0.20,0.28)*(1-S(t,1.52,1.60));st.R[1]+=3*env*Math.max(0,Math.sin(PI2*5*t));st.L[1]+=3*env*Math.max(0,Math.sin(PI2*5*t+Math.PI));}
 if(id==='c'){const env=S(t,12.60,12.66)*(1-S(t,13.54,13.60));st.L[1]+=3*env*Math.max(0,Math.sin(PI2*5*t+Math.PI));st.R[1]+=3*env*Math.max(0,Math.sin(PI2*5*t));}
 // peel (a): hands rotate opposite, until 14.40
 if(id==='a'){const env=1-S(t,14.25,14.40);st.peel=7*env*Math.sin(PI2*0.8*t);}
 // waves & group lift (greeting: pose starts 24.70; wave loops until 32.10, then rest)
 const wEnv=S(t,25.10,25.40)*(1-S(t,31.70,32.10));
 if(id==='c')st.L[0]+=13*wEnv*Math.sin(PI2*1.05*(t-25.10));
 if(id==='e'){st.R[0]+=14*wEnv*Math.sin(PI2*0.95*(t-25.20));st.L[1]+=7*wEnv*Math.sin(PI2*0.75*(t-25.10));}
 if(id==='d')st.R[1]+=7*wEnv*Math.sin(PI2*0.75*(t-25.10));
 // group shout lift (L10a–d, 31.05–31.95)
 const gu=clamp((t-31.05)/0.90);const gl=9*Math.pow(Math.sin(Math.PI*gu),2);
 if(id==='a'||id==='b')st.L[1]-=gl;
 if(id==='c')st.L[1]-=gl;
 if(id==='d')st.R[1]-=gl;
 if(id==='e'){st.L[1]-=gl;st.R[1]-=gl;}
 // nods
 st.nod=0;
 for(const [who,t0,d] of NODS){if(who!==id)continue;if(t>=t0&&t<=t0+d){const u=(t-t0)/d;const v=Math.pow(Math.sin(Math.PI*u),2);st.nod+=9*v;st.g[1]+=0.3*v;}}
 return st;
}
function ik2(sx,sy,tx,ty,l1,l2,elb){
 let dx=tx-sx,dy=ty-sy,d=Math.hypot(dx,dy);const max=(l1+l2)*0.985;
 if(d>max){dx*=max/d;dy*=max/d;d=max;}if(d<0.001){dx=0.001;d=0.001;}
 const a=(l1*l1-l2*l2+d*d)/(2*d),h=Math.sqrt(Math.max(0,l1*l1-a*a));
 const ux=dx/d,uy=dy/d;const px=sx+ux*a,py=sy+uy*a;
 return{ex:px+uy*h*elb,ey:py-ux*h*elb,hx:sx+dx,hy:sy+dy};
}
function rotPt(x,y,deg,cx,cy){const c=Math.cos(R2(deg)),s=Math.sin(R2(deg));const dx=x-cx,dy=y-cy;return[cx+dx*c-dy*s,cy+dx*s+dy*c];}

function handPts(st,id,t){
 // returns geometry context in root-local coords
 const P=PEOPLE[id],cr=st.cr,lean=st.lean,hip=[0,-128+cr];
 const neck=rotPt(0,-262+cr,lean,hip[0],hip[1]);
 const headRot=lean+st.head;
 const sL=rotPt(-RIG.shoulderHalf,-246+cr,lean,hip[0],hip[1]);
 const sR=rotPt(RIG.shoulderHalf,-246+cr,lean,hip[0],hip[1]);
 const headC=[neck[0]+Math.sin(R2(headRot))*50,neck[1]-Math.cos(R2(headRot))*50];
 let TL=st.L.slice(),TR=st.R.slice();
 return {hip,neck,headRot,sL,sR,TL,TR,headC};
}
function solveArm(S_,T_,headC,elb){
 const ik=ik2(S_[0],S_[1],T_[0],T_[1],RIG.upperArm,RIG.foreArm,1);
 const ik2_=ik2(S_[0],S_[1],T_[0],T_[1],RIG.upperArm,RIG.foreArm,-1);
 const cand=ik2_;
 const d1=Math.hypot(ik.ex-headC[0],ik.ey-headC[1]),d2=Math.hypot(cand.ex-headC[0],cand.ey-headC[1]);
 let k;
 if(elb===1)k=ik;else if(elb===-1)k=cand;else k=d2>d1?cand:ik;
 return k;
}

function drawHand(ctx,type,x,y,angDeg,skin,extra){
 const sh=shadeC(skin,0.16);
 ctx.save();ctx.translate(x,y);ctx.rotate(R2(angDeg));
 const fillBase=(fn)=>{ctx.fillStyle=skin;fn();ctx.fill();};
 if(type==='rest'){
  fillBase(()=>circ(ctx,0,0,13));
  fillBase(()=>ell(ctx,10,-4,5.5,9,0.5));
  ctx.fillStyle=rgba(sh,0.7);ell(ctx,3,4,7,6);ctx.fill();
  // overdraw skin centre to keep crescent
  ctx.strokeStyle=rgba(sh,0.6);ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,9,-0.4,1.2);ctx.stroke();
 }else if(type==='grip'){
  fillBase(()=>rr(ctx,-12.5,-10,25,20,7));
  ctx.strokeStyle=sh;ctx.lineWidth=2.5;ctx.lineCap='round';
  ctx.beginPath();for(const yy of [-4.5,0,4.5]){ctx.moveTo(-5,yy);ctx.lineTo(6,yy);}ctx.stroke();
  if(extra)ctx.rotate(R2(extra));
  ctx.fillStyle=rgba(sh,0.45);rr(ctx,-12.5,4,25,6,[0,0,7,7]);ctx.fill();
 }else if(type==='palm'){
  for(const a of [-24,-8,8,24]){ctx.save();ctx.translate(0,5);ctx.rotate(R2(a));fillBase(()=>rr(ctx,-3.5,0,7,20,3.5));ctx.restore();}
  fillBase(()=>circ(ctx,0,0,13));
  ctx.save();ctx.translate(-9,1);ctx.rotate(R2(-52));fillBase(()=>rr(ctx,-3.5,-2,7,16,3.5));ctx.restore();
  ctx.fillStyle=rgba(sh,0.55);ell(ctx,2,2,8,7);ctx.fill();
 }else if(type==='point'){
  fillBase(()=>rr(ctx,-4,4,8,29,4));
  fillBase(()=>circ(ctx,0,0,12));
  ctx.save();ctx.translate(-9,1);ctx.rotate(R2(-55));fillBase(()=>rr(ctx,-3.5,-1,7,14,3.5));ctx.restore();
  ctx.fillStyle=rgba(sh,0.5);ell(ctx,2,2,7,6);ctx.fill();
 }else if(type==='thumb'){
  fillBase(()=>rr(ctx,-12.5,-11,25,22,9));
  ctx.save();ctx.translate(5,-2);fillBase(()=>rr(ctx,-5,-4,10,26,5));ctx.restore();
  ctx.fillStyle=rgba(sh,0.5);rr(ctx,-12.5,2,25,9,[0,0,9,9]);ctx.fill();
 }else{ // 'type'
  ctx.fillStyle=skin;ctx.beginPath();ctx.moveTo(-12.5,-4);ctx.quadraticCurveTo(-12.5,-8.5,-8,-8.5);ctx.lineTo(8,-8.5);
  ctx.quadraticCurveTo(12.5,-8.5,12.5,-4);ctx.lineTo(12.5,5);ctx.quadraticCurveTo(12.5,8.5,9,8.5);
  ctx.lineTo(-9,8.5);ctx.quadraticCurveTo(-12.5,8.5,-12.5,5);ctx.closePath();ctx.fill();
  ctx.strokeStyle=sh;ctx.lineWidth=2.2;ctx.lineCap='round';ctx.beginPath();
  ctx.moveTo(-6,-3);ctx.lineTo(-3,-3);ctx.moveTo(0,-1);ctx.lineTo(3,-1);ctx.moveTo(6,-3);ctx.lineTo(9,-3);ctx.stroke();
 }
 ctx.restore();
}
function drawArm(ctx,id,side,st,g,dim){
 const P=PEOPLE[id];const skin=P.skin,sh=shadeC(skin,0.14);
 const s=side==='L'?g.sL:g.sR;
 const T=side==='L'?g.TL:g.TR;
 const type=side==='L'?st.hL:st.hR;
 const elb=(st.lean>0?-1:1)*(side==='L'?-1:1); // unresolved default: choose farther-from-head below
 const k=solveArm(s,T,g.headC,undefined);
 // elbow override: standard solver picks the candidate farther from the face
 const ex=k.ex,ey=k.ey,hx=k.hx,hy=k.hy;
 let ang=Math.atan2(hy-ey,hx-ex)*180/Math.PI;
 if(type==='point')ang=st.lean+180; // toward headward direction
 if(type==='thumb')ang=0;
 if(st.peel)ang+=(side==='L'?st.peel:-st.peel);
 // sleeve colour
 let sleeve=P.top;
 // arm stroke
 ctx.lineCap='round';ctx.lineJoin='round';
 ctx.strokeStyle=sleeve;ctx.lineWidth=STROKE.limbArm;
 ctx.beginPath();ctx.moveTo(s[0],s[1]);ctx.lineTo(ex,ey);ctx.lineTo(hx,hy);ctx.stroke();
 // cuff: last 12px of forearm in shade colour
 const dx=hx-ex,dy=hy-ey,L=Math.hypot(dx,dy)||1;const ux=dx/L,uy=dy/L;
 ctx.strokeStyle=P.top2===P.top?shadeC(P.top,0.2):(id==='e'?P.top2:shadeC(P.top,0.22));
 ctx.beginPath();ctx.moveTo(hx-ux*14,hy-uy*14);ctx.lineTo(hx-ux*2,hy-uy*2);ctx.stroke();
 // hand
 drawHand(ctx,type,hx,hy,ang,skin,0);
 return{hx,hy};
}
function drawPerson(ctx,id,t,part){
 const P=PEOPLE[id],st=getState(id,t);
 ctx.save();ctx.translate(P.x,930);ctx.scale(P.k,P.k);
 const g=handPts(st,id,t);
 if(part==='frontR'){
  if(id==='c')drawArm(ctx,id,'R',st,g);
  ctx.restore();return;
 }
 const cr=st.cr,lean=st.lean,skin=P.skin,sh=shadeC(skin,0.16);
 // ── legs
 const hipY=-128+cr;
 for(const side of ['L','R']){
  const sgn=side==='L'?-1:1;
  const A=[sgn*RIG.hipHalf,hipY],C=[sgn*RIG.ankleX,RIG.ankleY];
  const i1=ik2(A[0],A[1],C[0],C[1],RIG.thigh,RIG.shin,1),i2=ik2(A[0],A[1],C[0],C[1],RIG.thigh,RIG.shin,-1);
  const K=Math.abs(i2.ex)>Math.abs(i1.ex)?i2:i1;
  ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=P.legs;ctx.lineWidth=STROKE.limbLeg;
  ctx.beginPath();ctx.moveTo(A[0],A[1]);ctx.lineTo(K.ex,K.ey);ctx.lineTo(K.hx,K.hy);ctx.stroke();
  // leg shade
  ctx.strokeStyle=rgba('#06161C',0.16);ctx.lineWidth=8;
  ctx.beginPath();ctx.moveTo((A[0]+K.ex)/2+sgn*6,(A[1]+K.ey)/2);ctx.lineTo((K.ex+K.hx)/2+sgn*6,(K.ey+K.hy)/2);ctx.stroke();
  // shoe
  const sx0=sgn*RIG.ankleX;
  ctx.fillStyle=P.shoe;rr(ctx,sx0-22+sgn*5,-18,46,18,[9,9,4,4]);ctx.fill();
  ctx.fillStyle=rgba('#06161C',0.28);ctx.fillRect(sx0-21+sgn*5,-4,43,4);
 }
 // ── torso (rotated about hip by lean, breathing scaleY about hip)
 const phase=IDLE.breathPhase[id];
 const bScale=1+0.006*Math.sin(PI2*0.24*t+phase);
 ctx.save();
 ctx.translate(0,hipY);ctx.rotate(R2(lean));ctx.translate(0,-hipY);
 // breathing: scale about hip along torso axis
 ctx.translate(0,-128);ctx.scale(1,bScale);ctx.translate(0,128);
 const ty0=-254+cr,ty1=-122+cr;
 const torsoPath=()=>{const x0=-50,x1=50,w0=-42,w1=42,r=20;
  ctx.beginPath();ctx.moveTo(x0+r,ty0);ctx.lineTo(x1-r,ty0);ctx.quadraticCurveTo(x1,ty0,x1,ty0+r);
  ctx.lineTo(w1,ty1-r);ctx.quadraticCurveTo(w1,ty1,w1-r,ty1);ctx.lineTo(w0+r,ty1);
  ctx.quadraticCurveTo(w0,ty1,w0,ty1-r);ctx.lineTo(x0,ty0+r);ctx.quadraticCurveTo(x0,ty0,x0+r,ty0);ctx.closePath();};
 if(id==='d'){ // hood behind neck
  ctx.fillStyle=P.top2;ell(ctx,0,ty0+4,44,22);ctx.fill();ctx.fillStyle=rgba('#06161C',0.14);ell(ctx,0,ty0+10,30,12);ctx.fill();
 }
 ctx.fillStyle=(id==='e')?P.top2:P.top;torsoPath();ctx.fill();
 ctx.save();torsoPath();ctx.clip();
 // shade on the side away from the centre
 ctx.fillStyle=rgba('#06161C',0.16);ctx.fillRect(P.side<0?-54:30,ty0-6,24,ty1-ty0+12);
 // hem band
 ctx.fillStyle=(id==='e')?shadeC(P.top2,0.2):P.top2;ctx.fillRect(-56,ty1-10,112,14);
 if(id==='a'){ctx.fillStyle=P.top2;ctx.fillRect(-14,ty0-4,28,ty1-ty0+12);ctx.strokeStyle=rgba('#06161C',0.14);ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,ty0+6);ctx.lineTo(0,ty1);ctx.stroke();}
 if(id==='e'){ // V-neck + stitches
  ctx.fillStyle=P.top;ctx.beginPath();ctx.moveTo(-22,ty0-2);ctx.lineTo(22,ty0-2);ctx.lineTo(0,ty0+46);ctx.closePath();ctx.fill();
  ctx.fillStyle=rgba('#DDE6E2',0.55);for(let r=0;r<3;r++)for(let c=0;c<5;c++){const sx=(c-2)*14;const yy=ty0+50+r*14+Math.abs(c-2)*3;if(Math.abs(sx)<22+(-(yy-ty0)+50)*0.0+60){circ(ctx,sx,yy,1.9);ctx.fill();}}
 }
 ctx.restore();
 if(id==='b'){ctx.fillStyle=P.top2;rr(ctx,-30,ty0-8,60,18,8);ctx.fill();}
 if(id==='c'){ctx.fillStyle=P.top2;ell(ctx,0,ty0+2,26,10);ctx.fill();}
 if(id==='d'){ctx.strokeStyle='#F1E3C6';ctx.lineWidth=5;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-13,ty0+8);ctx.lineTo(-15,ty0+36);ctx.moveTo(13,ty0+8);ctx.lineTo(15,ty0+36);ctx.stroke();}
 ctx.restore();
 // ── head
 const neck=g.neck,headRot=g.headRot;
 const nodOff=st.nod||0;
 ctx.save();ctx.translate(neck[0],neck[1]);ctx.rotate(R2(headRot));ctx.translate(0,-50+nodOff);
 drawHead(ctx,id,P,t,st);
 ctx.restore();
 // headset cable (a) in root-local
 if(id==='a'){
  const hm=new DOMMatrix().translate(neck[0],neck[1]).rotate(headRot).translate(0,-50);
  const from=hm.transformPoint(new DOMPoint(-44,-12));
  const to={x:-34,y:-154};const gr=gravityRoom(t);
  const midx=(from.x+to.x)/2,midy=(from.y+to.y)/2;
  const dx=to.x-from.x,dy=to.y-from.y,L=Math.hypot(dx,dy)||1;
  const pl=pend('cable',t,0);
  const cx=midx+gr[0]*48+(-dy/L)*pl*1.4,cy=midy+gr[1]*48+(dx/L)*pl*1.4;
  ctx.strokeStyle='#22343A';ctx.lineWidth=STROKE.cable;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.quadraticCurveTo(cx,cy,to.x,to.y);ctx.stroke();
 }
 // ── badge
 {
  const ba=pend('badge',t,id==='a'?0:id==='b'?1:id==='c'?2:id==='d'?3:4) - lean;
  const m=S(turn(t),55,150);
  const anchorBase=[lerp(0,P.side*52,m),-250];
  const aR=rotPt(anchorBase[0],anchorBase[1],lean,g.hip[0],g.hip[1]);
  const dir=[-Math.sin(R2(ba)),Math.cos(R2(ba))];
  const cardC=[aR[0]+dir[0]*BADGE.len,aR[1]+dir[1]*BADGE.len];
  // neck sides in root local
  const n1=rotPt(-12,-254+cr,lean,g.hip[0],g.hip[1]),n2=rotPt(12,-254+cr,lean,g.hip[0],g.hip[1]);
  const c=Math.cos(R2(ba)),s=Math.sin(R2(ba));
  const topL=[cardC[0]+(-10*c-(-19)*s),cardC[1]+(-10*s+(-19)*c)];
  const topR=[cardC[0]+(10*c-(-19)*s),cardC[1]+(10*s+(-19)*c)];
  ctx.strokeStyle=BADGE.strap;ctx.lineWidth=STROKE.lanyard;ctx.lineCap='round';
  if(m<0.98){ctx.globalAlpha=1-m;ctx.beginPath();ctx.moveTo(n1[0],n1[1]);ctx.lineTo(topL[0],topL[1]);ctx.moveTo(n2[0],n2[1]);ctx.lineTo(topR[0],topR[1]);ctx.stroke();ctx.globalAlpha=1;}
  if(m>0.02){ctx.globalAlpha=m;ctx.beginPath();ctx.moveTo(n1[0],n1[1]);ctx.lineTo(cardC[0]+(-dir[0]*19),cardC[1]+(-dir[1]*19));ctx.stroke();ctx.globalAlpha=1;}
  ctx.save();ctx.translate(cardC[0],cardC[1]);ctx.rotate(R2(ba));
  ctx.fillStyle=BADGE.card;rr(ctx,-BADGE.w/2,-BADGE.h/2,BADGE.w,BADGE.h,BADGE.r);ctx.fill();
  ctx.fillStyle=rgba('#06161C',0.14);rr(ctx,4,-BADGE.h/2+2,8,BADGE.h-4,3);ctx.fill();
  ctx.fillStyle=BADGE.accent;circ(ctx,-4,-6,5.5);ctx.fill();rr(ctx,-10,5,15,4.5,2);ctx.fill();
  ctx.restore();
 }
 // ── arms
 const handL=drawArm(ctx,id,'L',st,g);
 const handR=drawArm(ctx,id,'R',st,g);
 // ── mug (b)
 if(id==='b'){
  const m=S(t,14.98,15.18);
  let mx=lerp(handR.hx,handL.hx,m),my=lerp(handR.hy,handL.hy,m);
  drawMug(ctx,mx,my,t);
 }
 // ── small mandarin (a peels)
 if(id==='a'&&t<14.80){
  const mx=(handL.hx+handR.hx)/2,my=(handL.hy+handR.hy)/2-8;
  drawSmallMandarin(ctx,mx,my,t);
 }
 ctx.restore();
}

function drawMug(ctx,x,y,t){
 const w=34,h=36;
 const showTilt=Q(t,20.02,20.50);
 const cx=x,top=y-h-2; // mug body above the gripping hand
 // handle (away from body centre)
 ctx.strokeStyle=shadeC('#F6E9D2',0.22);ctx.lineWidth=6;ctx.lineCap='round';
 ctx.beginPath();ctx.arc(cx+(x<0?-w/2:w/2),top+h*0.5,10,x<0?Math.PI*0.6:-Math.PI*0.4,x<0?Math.PI*1.4:Math.PI*0.4);ctx.stroke();
 // body
 ctx.fillStyle='#F6E9D2';rr(ctx,cx-w/2,top,w,h,[3,3,8,8]);ctx.fill();
 ctx.save();rr(ctx,cx-w/2,top,w,h,[3,3,8,8]);ctx.clip();
 ctx.fillStyle='#CDBD9E';ctx.fillRect(cx+w/2-9,top,10,h);
 ctx.fillStyle='#2F7A60';ctx.fillRect(cx-w/2,top+h*0.58,w,10);
 ctx.restore();
 // rim opening
 const rx=13.5,ryBase=3.5,ry=lerp(ryBase,9.5,showTilt);
 ctx.fillStyle='#E8DCC4';ell(ctx,cx,top+1,rx+2.5,ry+2);ctx.fill();
 // tea
 const rip=ripple(t,x*0.01);
 ctx.fillStyle='#8B4A26';ell(ctx,cx,top+2,rx,ry+rip*0.35);ctx.fill();
 ctx.strokeStyle=rgba('#C98A54',0.5+0.3*(1-showTilt));ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(cx,top+1.2,rx*0.62,ry*0.55,0,Math.PI*1.05,Math.PI*1.95);ctx.stroke();
}
function drawSmallMandarin(ctx,x,y,t){
 const peel=Q(t,0.25,1.35);
 const fade=1-S(t,14.68,14.80);if(fade<=0)return;
 ctx.save();ctx.translate(x,y);ctx.globalAlpha=fade;
 ctx.fillStyle=PAL.mandarin;circ(ctx,0,0,14);ctx.fill();
 ctx.fillStyle=PAL.mandarinShade;ell(ctx,4,5,9,9);ctx.fill();
 ctx.fillStyle=PAL.mandarin;circ(ctx,0,0,11);ctx.fill();
 // pale segments (eaten as he peels)
 const segs=3-(t>9.6?1:0);
 ctx.fillStyle='#FFE1B0';ell(ctx,0,1,7.5,8);ctx.fill();
 ctx.strokeStyle=rgba('#F5C184',0.9);ctx.lineWidth=1.6;
 for(let i=0;i<3;i++){const a=i*PI2/3+0.5*Math.sin(t*6);ctx.beginPath();ctx.moveTo(Math.cos(a)*2,Math.sin(a)*2);ctx.lineTo(Math.cos(a)*7,Math.sin(a)*7);ctx.stroke();}
 // half peel open
 ctx.save();ctx.rotate(-0.3-peel*1.15);
 ctx.fillStyle='#FFB25C';ctx.beginPath();ctx.ellipse(14,0,5.5,14,0,0,PI2);ctx.fill();
 ctx.fillStyle='#FFE1B0';ctx.beginPath();ctx.ellipse(15,0,2.6,11,0,0,PI2);ctx.fill();
 ctx.restore();
 ctx.fillStyle=PAL.leaf;ell(ctx,-2,-13,5,2.6,-0.4);ctx.fill();
 ctx.restore();
}

function drawHead(ctx,id,P,t,st){
 const skin=P.skin,skinSh=shadeC(skin,0.18),hair=P.hair,hairSh=shadeC(hair,0.2);
 const expr=EXPR[st.x]||EXPR.neutral;
 const wt=W(t);
 const px=P.x,fadeP=Math.max(0.25,1-Math.abs(px-960)/620);
 // ears
 ctx.fillStyle=skinSh;ell(ctx,-FACE.ears.x,FACE.ears.y,FACE.ears.rx,FACE.ears.ry);ctx.fill();ell(ctx,FACE.ears.x,FACE.ears.y,FACE.ears.rx,FACE.ears.ry);ctx.fill();
 // face
 ctx.fillStyle=skin;ell(ctx,0,0,RIG.headRx,RIG.headRy);ctx.fill();
 ctx.save();ell(ctx,0,0,RIG.headRx,RIG.headRy);ctx.clip();
 // shade away from centre
 ctx.fillStyle=skinSh;ell(ctx,P.side*24,9,32,46);ctx.fill();
 // laptop light toward the centre
 const lx=-P.side*24,ly=6;
 const lg=ctx.createRadialGradient(lx,ly,2,lx,ly,46);
 const la=0.24*(1-wt)*fadeP*(1+0.10*codePulse(t)); // v2: +10% pulse at each code line start
 lg.addColorStop(0,`rgba(215,236,230,${la})`);lg.addColorStop(1,'rgba(215,236,230,0)');
 ctx.fillStyle=lg;ctx.fillRect(-50,-56,100,112);
 // warm honey tint
 ctx.fillStyle=`rgba(255,200,122,${0.14*wt})`;ctx.fillRect(-50,-56,100,112);
 ctx.restore();
 const headRotTotal=st.lean+st.head;
 const hairRel=(kind,i)=>pend(kind,t-0.03*i,i)-headRotTotal;

 // ── hair
 ctx.save();
 if(id==='a'){
  ctx.save();ell(ctx,0,-2,46,50);ctx.clip();ctx.fillStyle=hair;ctx.fillRect(-52,-62,104,45);ctx.restore();
  // side sweep
  ctx.fillStyle=hair;ctx.beginPath();ctx.moveTo(-44,-26);ctx.quadraticCurveTo(-12,-42,28,-34);ctx.quadraticCurveTo(46,-28,47,-16);ctx.quadraticCurveTo(22,-22,-2,-16);ctx.quadraticCurveTo(-26,-14,-44,-26);ctx.closePath();ctx.fill();
  // 3 fringe strands
  for(let j=0;j<3;j++){const rx=[-24,-6,12][j],ry=[-22,-19,-21][j];ctx.save();ctx.translate(rx,ry);ctx.rotate(R2(hairRel('fringe',j)*0.8));ctx.fillStyle=hair;ctx.beginPath();ctx.moveTo(-5,0);ctx.lineTo(5,0);ctx.quadraticCurveTo(3,10,-1,15);ctx.quadraticCurveTo(-4,8,-5,0);ctx.closePath();ctx.fill();ctx.restore();}
 }else if(id==='b'){
  ctx.save();ell(ctx,0,-2,46,50);ctx.clip();ctx.fillStyle=hair;ctx.fillRect(-52,-62,104,42);ctx.restore();
  for(let j=0;j<2;j++){const rx=[-11,7][j];ctx.save();ctx.translate(rx,-24);ctx.rotate(R2(hairRel('fringe',j)*0.5));ctx.fillStyle=hair;rr(ctx,-7,0,14,8,3);ctx.fill();ctx.restore();}
  // beard crescent with mouth opening clear
  ctx.save();ell(ctx,0,0,RIG.headRx,RIG.headRy);ctx.clip();
  ctx.fillStyle=hair;ctx.beginPath();ctx.rect(-50,8,100,50);ctx.fill();
  ctx.fillStyle=hairSh;ctx.beginPath();ctx.rect(10,8,40,50);ctx.fill();
  ctx.fillStyle=skin;ell(ctx,0,25,16,11);ctx.fill(); // inner mouth opening stays clear
  ctx.restore();
 }else if(id==='c'){
  // centre-parted smooth cap
  ctx.save();ell(ctx,0,-2,46,50);ctx.clip();ctx.fillStyle=hair;
  ctx.beginPath();ctx.moveTo(-52,-8);ctx.quadraticCurveTo(-48,-46,0,-52);ctx.quadraticCurveTo(48,-46,52,-8);
  ctx.quadraticCurveTo(36,-30,3,-24);ctx.lineTo(0,-32);ctx.lineTo(-3,-24);ctx.quadraticCurveTo(-36,-30,-52,-8);ctx.closePath();ctx.fill();ctx.restore();
  // curved fringe strands, 2 per side
  const roots=[[-30,-16],[-18,-22],[18,-22],[30,-16]];
  roots.forEach((rt,j)=>{ctx.save();ctx.translate(rt[0],rt[1]);ctx.rotate(R2(hairRel('fringe',j)*0.8));
   const sgn=rt[0]<0?-1:1;ctx.fillStyle=hair;ctx.beginPath();ctx.moveTo(-6,0);ctx.quadraticCurveTo(sgn*6,8,sgn*2,20);
   ctx.quadraticCurveTo(-sgn*2,10,-6,0);ctx.closePath();ctx.fill();ctx.restore();});
  // braid — rooted at the hairline by the ear (was [-34,8] on the cheek: gap by the ear, bead over the cheek)
  const piv=[-42,-14];let cx=piv[0],cy=piv[1];
  ctx.fillStyle=hair;ell(ctx,-43,-13,8,11,-0.25);ctx.fill(); // root wedge joining the cap to the first bead
  for(let j=0;j<6;j++){const ang=braidBead(t,j)-headRotTotal;const dx=-Math.sin(R2(ang)),dy=Math.cos(R2(ang));
   const r=lerp(10,5,j/5);const ox=cx+dx*(r+ (j===0?2:6)),oy=cy+dy*(r+(j===0?2:6));
   ctx.fillStyle=hair;circ(ctx,ox,oy,r);ctx.fill();
   ctx.fillStyle=hairSh;ctx.beginPath();ctx.arc(ox,oy,r,-0.2,PI2*0.4);ctx.lineTo(ox,oy);ctx.closePath();ctx.fill();
   cx=ox;cy=oy;
   if(j===5){ // mustard tie + tuft
    ctx.save();ctx.translate(cx,cy);ctx.rotate(R2(ang));ctx.fillStyle=PAL.mustard;rr(ctx,-8,r-1,16,7,3);ctx.fill();
    ctx.fillStyle=hair;ctx.beginPath();ctx.moveTo(-6,r+6);ctx.lineTo(6,r+6);ctx.lineTo(1,r+18);ctx.lineTo(-2,r+16);ctx.closePath();ctx.fill();ctx.restore();
   }
  }
 }else if(id==='d'){
  // curls around upper skull
  for(const c of CURLS_D){ctx.fillStyle=hair;circ(ctx,c.x,c.y,c.r);ctx.fill();ctx.fillStyle=hairSh;ctx.beginPath();ctx.arc(c.x,c.y,c.r,0.2,PI2*0.62);ctx.lineTo(c.x,c.y);ctx.closePath();ctx.fill();}
  // hooded hair cap underneath curls
  ctx.save();ell(ctx,0,-2,45,49);ctx.clip();ctx.fillStyle=hair;ctx.fillRect(-50,-60,100,36);ctx.restore();
  // 4 loose forehead curls (gravity sway)
  const fr=[[-26,-20],[-8,-24],[9,-24],[26,-19]];
  fr.forEach((rt,j)=>{const rel=hairRel('fringe',j+10);const ox=-Math.sin(R2(rel))*9,oy=Math.cos(R2(rel))*9;
   ctx.fillStyle=hair;circ(ctx,rt[0]+ox,rt[1]+oy,10);ctx.fill();ctx.fillStyle=hairSh;ctx.beginPath();ctx.arc(rt[0]+ox,rt[1]+oy,10,0.3,PI2*0.6);ctx.lineTo(rt[0]+ox,rt[1]+oy);ctx.closePath();ctx.fill();});
 }else if(id==='e'){
  ctx.save();ell(ctx,0,-2,46,50);ctx.clip();ctx.fillStyle=hair;ctx.fillRect(-52,-62,104,42);ctx.restore();
  // quiff (one 2-strand quiff)
  ctx.fillStyle=hair;ell(ctx,-10,-45,20,9,-0.42);ctx.fill();ell(ctx,6,-47,18,8,-0.16);ctx.fill();
  ctx.fillStyle=hairSh;ell(ctx,4,-44,14,4,-0.16);ctx.fill();
 }
 ctx.restore();

 const g0=st.g;const gx=clamp(g0[0],-1,1)*FACE.gazePx[0],gy=clamp(g0[1],-1,1)*FACE.gazePx[1];
 // cheeks & nose
 ctx.fillStyle=`rgba(217,112,90,${FACE.cheeks.a*1.6})`;circ(ctx,-FACE.cheeks.x,FACE.cheeks.y,FACE.cheeks.r);ctx.fill();circ(ctx,FACE.cheeks.x,FACE.cheeks.y,FACE.cheeks.r);ctx.fill();
 ctx.fillStyle=skinSh;circ(ctx,FACE.nose.x,FACE.nose.y,FACE.nose.r);ctx.fill();
 // eyes
 const bl=blinkAmt(id,t);
 const eyeK=Math.max(0.64,expr.eye)*(1-bl*0.93);
 for(const sgn of [-1,1]){
  const ex=sgn*FACE.eyeX+gx,ey=FACE.eyeY+gy;
  ctx.fillStyle=FACE.eye.c;ell(ctx,ex,ey,FACE.eye.rx,Math.max(0.9,7.2*eyeK));ctx.fill();
  if(bl<0.25){ctx.fillStyle='rgba(255,255,255,0.55)';circ(ctx,ex-1.3,ey-Math.max(1,7.2*eyeK*0.35),1.3);ctx.fill();}
 }
 // brows
 const browCol=mix(hair,'#141010',0.35);
 ctx.strokeStyle=browCol;ctx.lineWidth=STROKE.brow;ctx.lineCap='round';
 for(const sgn of [-1,1]){
  let by=FACE.browY+expr.by;
  if(expr.oneBrow&&sgn===1)by+=expr.oneBrow;
  ctx.save();ctx.translate(sgn*FACE.eyeX,by);ctx.rotate(R2(sgn*expr.br));
  ctx.beginPath();ctx.moveTo(-FACE.browL/2,0);ctx.lineTo(FACE.browL/2,0);ctx.stroke();ctx.restore();
 }
 // mouth
 const talk=talkOpen(id,t);
 const mcol='#3A1C1E';
 ctx.strokeStyle=mcol;ctx.fillStyle=mcol;ctx.lineCap='round';ctx.lineJoin='round';
 if(expr.mo>0.5||talk>0.6){
  const open=expr.mo+talk*0.85;const rx=expr.mw*(expr.mo>0.5?0.98:0.82)+talk*0.2,ry=open*0.72+2.2;
  ell(ctx,0,FACE.mouthY+(expr.mc*0.12),rx,ry);ctx.fill();
  ctx.save();ell(ctx,0,FACE.mouthY+(expr.mc*0.12),rx,ry);ctx.clip();
  ctx.fillStyle='#C0524E';ell(ctx,0,FACE.mouthY+ry*0.55+talk*0.2,rx*0.6,ry*0.55);ctx.fill();ctx.restore();
 }else{
  ctx.lineWidth=STROKE.mouth;ctx.beginPath();ctx.moveTo(-expr.mw,FACE.mouthY-expr.mc*0.12);
  ctx.quadraticCurveTo(0,FACE.mouthY+expr.mc*1.35,expr.mw,FACE.mouthY-expr.mc*0.12);ctx.stroke();
 }
 // glasses (e)
 if(id==='e'){
  ctx.strokeStyle='#1E3F47';ctx.lineWidth=STROKE.glasses;ctx.lineCap='round';
  for(const sgn of [-1,1]){circ(ctx,sgn*17,-1,14);ctx.stroke();}
  ctx.beginPath();ctx.moveTo(-3,-2);ctx.quadraticCurveTo(0,-6,3,-2);ctx.stroke();
  ctx.beginPath();ctx.moveTo(-31,-3);ctx.lineTo(-41,-2);ctx.moveTo(31,-3);ctx.lineTo(41,-2);ctx.stroke();
 }
 // headset (a)
 if(id==='a'){
  ctx.strokeStyle='#22343A';ctx.lineWidth=7;ctx.lineCap='round';
  ctx.beginPath();ctx.arc(0,-2,49,Math.PI*1.04,Math.PI*1.96);ctx.stroke();
  ctx.fillStyle='#22343A';rr(ctx,-52,-14,17,28,6);ctx.fill();rr(ctx,35,-14,17,28,6);ctx.fill();
  ctx.fillStyle=rgba('#06161C',0.3);rr(ctx,-49,-11,5,22,2);ctx.fill();rr(ctx,38,-11,5,22,2);ctx.fill();
  ctx.strokeStyle='#22343A';ctx.lineWidth=4.5;ctx.beginPath();ctx.moveTo(-44,12);ctx.quadraticCurveTo(-44,25,-18,25);ctx.lineTo(-15,25);ctx.stroke();
  ctx.fillStyle='#22343A';circ(ctx,-14,25,5);ctx.fill();
 }
}

// ───────────────────────────── 10. DESK, LAPTOP, BOX, STAR, MANDARIN ─────────────────────────────
function drawDesk(ctx){
 const d=DESK;
 // legs
 ctx.fillStyle=d.shade;rr(ctx,d.legX[0]-d.legW/2,d.y+d.th-4,d.legW,930-d.y-d.th+4,3);ctx.fill();rr(ctx,d.legX[1]-d.legW/2,d.y+d.th-4,d.legW,930-d.y-d.th+4,3);ctx.fill();
 // drawer unit
 const [dx,dy,dw,dh]=d.drawer;ctx.fillStyle=d.shade;rr(ctx,dx,dy,dw,dh,4);ctx.fill();
 ctx.fillStyle=d.c;rr(ctx,dx+6,dy+5,dw-12,dh-10,3);ctx.fill();ctx.fillStyle=d.shade;circ(ctx,dx+dw/2,dy+dh/2,4);ctx.fill();
 // top
 ctx.fillStyle=d.c;rr(ctx,d.x0,d.y,d.x1-d.x0,d.th,5);ctx.fill();
 ctx.fillStyle=shadeC(d.c,0.22);ctx.fillRect(d.x0+2,d.y+d.th-5,d.x1-d.x0-4,5);
 ctx.fillStyle=rgba('#FFE6C4',0.18);ctx.fillRect(d.x0+4,d.y+2,d.x1-d.x0-8,3);
 // lip
 ctx.fillStyle=d.shade;rr(ctx,d.lip.x,d.y-d.lip.h+1,d.lip.w,d.lip.h,3);ctx.fill();
}
function drawLaptop(ctx){
 const L=LAPTOP;
 ctx.fillStyle=L.shade;rr(ctx,L.base[0],L.base[1],L.base[2],L.base[3],2);ctx.fill();
 ctx.fillStyle=L.c;rr(ctx,L.x,L.y,L.w,L.h,L.r);ctx.fill();
 ctx.save();rr(ctx,L.x,L.y,L.w,L.h,L.r);ctx.clip();
 ctx.fillStyle=L.shade;ctx.fillRect(L.x+L.w-12,L.y,14,L.h);ctx.fillRect(L.x,L.y+L.h-7,L.w,8);
 ctx.restore();
 // sticker: plain mandarin circle r9
 const cx=L.x+L.w/2,cy=L.y+L.h/2+1;
 ctx.fillStyle=PAL.mandarin;circ(ctx,cx,cy,9);ctx.fill();
 ctx.fillStyle=PAL.mandarinShade;ctx.beginPath();ctx.arc(cx,cy,9,0.3,1.9);ctx.lineTo(cx,cy);ctx.closePath();ctx.fill();
 ctx.fillStyle=PAL.green;ell(ctx,cx+5,cy-9,4,2,0.6);ctx.fill();
}
function drawStarBox(ctx,t){
 const B=BOX;
 const x=B.x,y=B.y,w=B.w,h=B.h;
 // box front
 ctx.fillStyle=B.c;rr(ctx,x,y,w,h,3);ctx.fill();
 ctx.save();rr(ctx,x,y,w,h,3);ctx.clip();
 ctx.fillStyle=B.shade;ctx.fillRect(x,y+h-7,w,8);ctx.fillRect(x+w-10,y,10,h);
 // ribbon vertical
 ctx.fillStyle=B.ribbon;ctx.fillRect(x+w/2-8,y,16,h);
 ctx.restore();
 // opening: dark slot revealed when lid opens
 const open=Q(t,22.12,22.32);
 if(open>0.01){ctx.fillStyle='#4A2C22';ctx.fillRect(x+4,y-1,w-8,3+4*open);}
 // bow (scales to 0 at 22.08–22.18)
 const bow=1-Q(t,22.08,22.18);
 if(bow>0.01){
  ctx.save();ctx.translate(x+w/2,y-1);ctx.scale(bow,bow);
  ctx.fillStyle=B.ribbon;ell(ctx,-11,-5,11,7,0.5);ctx.fill();ell(ctx,11,-5,11,7,-0.5);ctx.fill();
  ctx.fillStyle=shadeC(B.ribbon,0.25);circ(ctx,0,-2,5);ctx.fill();ctx.restore();
 }
 // lid hinged at [800,718], rotates -108*open
 ctx.save();ctx.translate(x,y);ctx.rotate(R2(-108*open));
 ctx.fillStyle=B.c;rr(ctx,0,-10,w,10,[5,5,2,2]);ctx.fill();
 ctx.fillStyle=B.ribbon;ctx.fillRect(w/2-8,-10,16,10);
 ctx.fillStyle=B.shade;ctx.fillRect(2,-2,w-4,2);
 ctx.restore();
}
function drawStar(ctx,t){
 const p=starPos(t);if(!p)return;
 const sy=lerp(0.18,1,S(t,22.35,22.65));
 const rot=12*(1-Q(t,22.35,23.36));
 const sg=S(t,24.10,24.28);
 ctx.save();ctx.translate(p[0],p[1]);ctx.rotate(R2(rot));ctx.scale(1,sy);
 const {R,ri}=STAR;
 for(let i=0;i<5;i++){
  const a=90+i*72;const base=STAR.points[i][0];
  const tip=[Math.cos(R2(a))*R,Math.sin(R2(a))*R];
  const i1=[Math.cos(R2(a-36))*ri,Math.sin(R2(a-36))*ri];
  const i2=[Math.cos(R2(a+36))*ri,Math.sin(R2(a+36))*ri];
  const cA=mix(mix(base,'#FFD06A',0.35),'#FFE09A',0.45*sg);
  const cB=mix(shadeC(base,0.12),'#FFE09A',0.30*sg);
  ctx.fillStyle=cA;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(i1[0],i1[1]);ctx.lineTo(tip[0],tip[1]);ctx.closePath();ctx.fill();
  ctx.fillStyle=cB;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(tip[0],tip[1]);ctx.lineTo(i2[0],i2[1]);ctx.closePath();ctx.fill();
 }
 // centre pentagon r17
 ctx.fillStyle=mix('#FFD06A','#FFF0C0',0.4*sg);ctx.beginPath();
 for(let i=0;i<5;i++){const a=R2(-90+i*72);const x=Math.cos(a)*17,y=Math.sin(a)*17;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.closePath();ctx.fill();
 ctx.restore();
}
function drawMandarin(ctx,x,y,rot,c,sh,r){
 const R=r||MANDARIN.r;
 ctx.save();ctx.translate(x,y);ctx.rotate(R2(rot));
 ctx.fillStyle=c||MANDARIN.c;ell(ctx,0,0,R*1.05,R*0.98);ctx.fill();
 ctx.fillStyle=sh||MANDARIN.shade;ctx.beginPath();ctx.ellipse(0,0,R*1.05,R*0.98,0,0.2,PI2*0.62);ctx.lineTo(0,0);ctx.closePath();ctx.fill();
 ctx.fillStyle=rgba('#7A3A12',0.35);
 for(let i=0;i<6;i++){const a=i*1.9+0.4,rad=R*(0.25+0.12*(i%3));circ(ctx,Math.cos(a)*rad,Math.sin(a)*rad,R*0.07);ctx.fill();}
 // stem
 ctx.fillStyle='#4E6B35';circ(ctx,0,-R*0.95,R*0.16);ctx.fill();
 // leaf
 ctx.fillStyle=MANDARIN.leaf;ctx.save();ctx.translate(0,-R*0.98);ctx.rotate(-0.45);ell(ctx,R*0.42,-R*0.05,R*0.42,R*0.16);ctx.fill();ctx.restore();
 ctx.restore();
}

// ───────────────────────────── 11. LIGHTS INSIDE ROOM ─────────────────────────────
function drawLights(ctx,t,tLive){
 const wt=W(t);
 ctx.save();
 wallPath(ctx);ctx.clip('evenodd');
 // veil multiply
 let a=0.34*(1-wt);if(a>0.001){ctx.globalCompositeOperation='multiply';ctx.fillStyle=`rgba(92,124,146,${a})`;ctx.fillRect(0,0,1920,1080);}
 a=0.20*wt;if(a>0.001){ctx.globalCompositeOperation='soft-light';ctx.fillStyle=`rgba(255,200,122,${a})`;ctx.fillRect(0,0,1920,1080);}
 // laptop light
 ctx.globalCompositeOperation='screen';
 const la=(0.30-0.25*wt)*(1+0.02*Math.sin(PI2*0.4*t))*(1+0.10*codePulse(t));
 if(la>0.002){const g=ctx.createRadialGradient(960,690,20,960,690,430);g.addColorStop(0,`rgba(207,232,228,${la})`);g.addColorStop(1,'rgba(207,232,228,0)');ctx.fillStyle=g;ctx.fillRect(530,260,860,760);}
 // tree glow
 const tg=0.42*wt*breath(tLive);
 if(tg>0.002){const g=ctx.createRadialGradient(960,330,40,960,330,620);g.addColorStop(0,`rgba(255,190,98,${tg})`);g.addColorStop(1,'rgba(255,190,98,0)');ctx.fillStyle=g;ctx.fillRect(340,0,1240,950);}
 // star glow
 const sg=starGlow(tLive);
 if(sg>0.002){const g=ctx.createRadialGradient(960,620,8,960,620,190);g.addColorStop(0,`rgba(255,224,154,${sg})`);g.addColorStop(1,'rgba(255,224,154,0)');ctx.fillStyle=g;ctx.fillRect(760,420,400,400);}
 ctx.globalCompositeOperation='source-over';
 // warm pool on former ceiling
 if(wt>0.002){ctx.fillStyle=`rgba(255,200,122,${0.22*wt})`;ell(ctx,960,48,430,34);ctx.fill();}
 ctx.restore();
}

// ───────────────────────────── 12. BUBBLES / LABEL / GREETING ─────────────────────────────
function bubbleStyle(kind){return kind==='ai'?BUBBLE.ai:BUBBLE.team;}
function drawBubbleBg(ctx,r,kind,squareCorner,tail){
 const st=bubbleStyle(kind);const [x,y,w,h]=r;
 const rad=[st.radius,st.radius,st.radius,st.radius];
 if(squareCorner==='bl')rad[3]=st.square;else if(squareCorner==='tl')rad[0]=st.square;else if(squareCorner==='br')rad[2]=st.square;else if(squareCorner==='tr')rad[1]=st.square;
 ctx.save();ctx.fillStyle=st.fill;
 ctx.shadowColor='rgba(8,24,30,0.28)';ctx.shadowBlur=14;ctx.shadowOffsetY=8;
 rr(ctx,x,y,w,h,rad);ctx.fill();
 ctx.shadowColor='rgba(0,0,0,0)';ctx.shadowBlur=0;ctx.shadowOffsetY=0;ctx.shadowOffsetX=0;
 if(tail){const [tx,ty]=tail;
  // tail base: 46 px on the nearest edge
  let bx=tx,by=ty,bnx=0,bny=0;
  if(ty>y+h){by=y+h;bx=clamp(tx,x+30,x+w-30);bny=1;}
  else if(ty<y){by=y;bx=clamp(tx,x+30,x+w-30);bny=-1;}
  else if(tx<x){bx=x;by=clamp(ty,y+30,y+h-30);bnx=-1;}
  else{bx=x+w;by=clamp(ty,y+30,y+h-30);bnx=1;}
  const half=23;const px=-bny,py=bnx; // along edge
  const b1=[bx+px*half,by+py*half],b2=[bx-px*half,by-py*half];
  ctx.fillStyle=st.fill;ctx.beginPath();ctx.moveTo(b1[0],b1[1]);
  ctx.quadraticCurveTo(lerp(bx,tx,0.45)+ (bnx?bnx*10:0),lerp(by,ty,0.45)+(bny?bny*10:0),tx,ty);
  ctx.quadraticCurveTo(lerp(bx,tx,0.6)-(bnx?bnx*4:0),lerp(by,ty,0.6)-(bny?bny*4:0),b2[0],b2[1]);
  ctx.closePath();ctx.fill();
 }
 ctx.restore();
}
function aiLabel(ctx,r,x,base){text(ctx,TEXT.ai,x,base,'label',TYPE.label.s,BUBBLE.ai.label);}

function drawRequestCard(ctx,t){
 if(t>=12.40)return;
 const A=V2.req,B=V2.d1;
 const fade=1-S(t,T.clearOut[0],T.clearOut[1]);if(fade<=0.001)return;
 const u=t>=T.fly[0]?Q(t,T.fly[0],T.fly[1]):0;
 const flying=t>=T.fly[0];
 const r=flying?[lerp(A[0],B[0],u),lerp(A[1],B[1],u),lerp(A[2],B[2],u),lerp(A[3],B[3],u)]:A;
 ctx.save();ctx.globalAlpha=fade;
 drawBubbleBg(ctx,r,'team',null,null);
 const tx=lerp(V2.reqX,V2.d1Text[0],u),ty=lerp(V2.reqBase,V2.d1Text[1],u),ts=lerp(V2.reqSize,64,u);
 if(t>=T.fly[0]){ctx.save();ctx.globalAlpha=fade*0.70*S(t,T.fly[0]+0.10,T.fly[1]);text(ctx,TEXT.taskLabel,V2.d1Label[0],V2.d1Label[1],'cardLabel',40,'#12303A');ctx.restore();}
 text(ctx,TEXT.req1,tx,ty,'req',ts,'#12303A');
 const w72=measure(ctx,TEXT.req1,'req',V2.reqSize);
 const w64=measure(ctx,TEXT.req1,'cardMain',64);
 // window underline: grows linearly 1.90–3.20, y246, 6 px, #F08A32
 if(t>=T.reqUnder[0]&&!flying){
  const p=clamp((t-T.reqUnder[0])/(T.reqUnder[1]-T.reqUnder[0]));
  const a=1-S(t,T.fold[0],T.fold[0]+0.10);
  ctx.fillStyle=rgba('#F08A32',a);rr(ctx,V2.reqX,V2.underlineY,Math.max(1,w72*p),V2.underlineH,3);ctx.fill();
 }
 // caret + send button (send press at 3.45: scale .92 for 0.10 s; gone with the fold)
 if(!flying){
  const aux=1-S(t,T.fold[0],T.fold[0]+0.10);
  if(aux>0.001){
   if(t<T.send1&&caret(t)){ctx.save();ctx.globalAlpha=fade*aux;ctx.fillStyle=BUBBLE.caret.fill;rr(ctx,V2.reqX+w72+8,V2.reqBase-V2.reqSize*0.80,BUBBLE.caret.w,V2.reqSize*0.90,3);ctx.fill();ctx.restore();}
   const press=S(t,T.send1-0.05,T.send1)*(1-S(t,T.sendPress[1],T.sendPress[1]+0.10));
   ctx.save();ctx.globalAlpha=fade*aux;drawSendButton(ctx,V2.reqSend[0],V2.reqSend[1],BUBBLE.send.r,1-0.08*press);ctx.restore();
  }
 }
 // task-card underline: 5 px #F08A32, grows 10.70–11.30
 if(t>=T.taskUnder[0]){
  const p=clamp((t-T.taskUnder[0])/(T.taskUnder[1]-T.taskUnder[0]));
  ctx.fillStyle='#F08A32';rr(ctx,V2.d1Text[0],V2.d1Under,Math.max(1,w64*p),5,2.5);ctx.fill();
 }
 ctx.restore();
}

function drawNewCode(ctx,t){
 const Wd=V2;const x=Wd.codeX,bases=Wd.codeBases,D=Wd.typeDur;
 // line-4 highlight behind the code: x 944–1612, 46 px high, fade in 5.35–5.50
 if(t>=T.highlight[0]){const a=0.28*S(t,T.highlight[0],T.highlight[1]);ctx.fillStyle=rgba('#E0A93B',a);rr(ctx,944,bases[3]-36,1612-944,46,8);ctx.fill();}
 ctx.font=fontStr('code',38);ctx.letterSpacing='0px';const cw=ctx.measureText('0').width;
 ctx.textAlign='left';ctx.textBaseline='alphabetic';
 let curK=-1,curN=0;
 for(let k=0;k<4;k++){
  const s=T.starts[k];if(t<s)continue;
  const line=TEXT.newCode[k],L=line.length;
  const n=Math.min(L,Math.floor((t-s)/D*L+1e-9));
  let q0=-1,q1=-1;
  if(k>0){q0=line.indexOf('"');q1=line.lastIndexOf('"');}
  for(let i=0;i<n;i++){
   let col='#F6E9D2';
   if(k===0){if(i<9)col='#E0A93B';}
   else if(q0>=0&&i>=q0&&i<=q1)col='#F4B26B';
   ctx.fillStyle=col;ctx.fillText(line[i],x+i*cw,bases[k]);
  }
  curK=k;curN=n;
 }
 // block caret #F6E9D2: solid while a line is being typed, blinking (v1 1 Hz caret) in the pauses and after the last line
 if(curK>=0){
  const s=T.starts[curK];const isTyping=(t-s)<D;
  if(isTyping||caret(t)){ctx.fillStyle='#F6E9D2';ctx.fillRect(x+curN*cw+1,bases[curK]-29,cw,36);}
 }
}

function drawWorkingWindow(ctx,t){
 if(t>=T.fold[1])return;
 const Wd=V2;const [x0,y0,x1,y1]=Wd.win;
 const u=clamp((t-T.fold[0])/(T.fold[1]-T.fold[0]));
 const e=u*u; // ease-in
 const sc=1-0.85*e; // 1 → 0.15 towards the laptop lid centre
 const fade=1-S(t,T.fold[0]+0.15,T.fold[1]);
 ctx.save();ctx.globalAlpha=fade;
 ctx.translate(960,729);ctx.scale(sc,sc);ctx.translate(-960,-729);
 // window panel + soft shadow
 ctx.save();ctx.shadowColor='rgba(10,29,36,0.35)';ctx.shadowBlur=26;ctx.shadowOffsetY=10;
 ctx.fillStyle='rgba(15,42,51,0.96)';rr(ctx,x0,y0,x1-x0,y1-y0,Wd.winR);ctx.fill();ctx.restore();
 ctx.save();rr(ctx,x0,y0,x1-x0,y1-y0,Wd.winR);ctx.clip();
 // title bar
 ctx.fillStyle='#F6E9D2';rr(ctx,x0,y0,x1-x0,Wd.titleBarH,[Wd.winR,Wd.winR,0,0]);ctx.fill();
 for(const [dx,c] of Wd.dots){ctx.fillStyle=c;circ(ctx,dx,88,Wd.dotR);ctx.fill();}
 text(ctx,TEXT.winTitle,Wd.titleCx,Wd.titleBase,'winTitle',40,'#12303A','center');
 // column divider x 838, y 140–488, 2 px, #F6E9D2 at 0.15
 ctx.fillStyle='rgba(246,233,210,0.15)';ctx.fillRect(Wd.divider[0]-1,Wd.divider[1],2,Wd.divider[2]-Wd.divider[1]);
 // left column
 text(ctx,TEXT.tasksTitle,Wd.tasksTitle[0],Wd.tasksTitle[1],'winHead',44,'#F6E9D2');
 Wd.rowYs.forEach((yy,i)=>{
  ctx.strokeStyle='#6FBF95';ctx.lineWidth=4;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();ctx.moveTo(Wd.rowX+1,yy-12);ctx.lineTo(Wd.rowX+7,yy-5);ctx.lineTo(Wd.rowX+19,yy-22);ctx.stroke();
  text(ctx,TEXT.doneItems[i],Wd.rowTextX,yy,'winRow',40,'rgba(246,233,210,0.65)');
 });
 // last-task card (pulse 0.35–1.15: 1 → 1.03 → 1 about the card centre, one smooth sine)
 {
  const [cx0,cy0,cw,ch]=Wd.card;const pcx=cx0+cw/2,pcy=cy0+ch/2;
  const p=1+0.03*Math.sin(Math.PI*clamp((t-0.35)/0.80));
  ctx.save();ctx.translate(pcx,pcy);ctx.scale(p,p);ctx.translate(-pcx,-pcy);
  ctx.fillStyle='#F08A32';rr(ctx,cx0,cy0,cw,ch,16);ctx.fill();
  ctx.save();rr(ctx,cx0,cy0,cw,ch,16);ctx.clip();ctx.fillStyle='rgba(18,48,58,0.08)';ctx.fillRect(cx0,cy0+ch-10,cw,10);ctx.restore();
  const maxW=cx0+cw-24-Wd.cardTitle[0];
  const ts1=fitSize(ctx,[TEXT.cardTitle],'winCard',maxW);
  const ts2=fitSize(ctx,[TEXT.cardItem],'winCard',maxW);
  text(ctx,TEXT.cardTitle,Wd.cardTitle[0],Wd.cardTitle[1],'winCard',ts1,'#12303A');
  const ts=Math.min(ts1,ts2);
  const [bx,by,bs]=Wd.checkbox;ctx.strokeStyle='#12303A';ctx.lineWidth=4;rr(ctx,bx,by,bs,bs,6);ctx.stroke();
  text(ctx,TEXT.cardItem,Wd.cardItem[0],Wd.cardItem[1],'winCard',ts,'#12303A');
  ctx.restore();
 }
 // «ИИ» chip
 {const [chx,chy,chw,chh]=Wd.chip;ctx.fillStyle='#F6E9D2';rr(ctx,chx,chy,chw,chh,14);ctx.fill();
  text(ctx,TEXT.ai,chx+chw/2,342,'winTitle',40,'#12303A','center');}
 // old code 0.00–3.45 (α .45), fades 3.45–3.65
 {const a=1-S(t,3.45,3.65);if(a>0.001){ctx.save();ctx.globalAlpha=fade*a*0.45;for(let i=0;i<4;i++)text(ctx,TEXT.oldCode[i],Wd.codeX,Wd.codeBases[i],'code',38,'#F6E9D2');ctx.restore();}}
 // new code
 drawNewCode(ctx,t);
 ctx.restore(); // clip
 ctx.restore();
}

function drawWedge(ctx,t){
 const a=1-S(t,T.fold[0],T.fold[0]+0.20);if(a<=0.001)return; // wedge fades 5.85–6.05
 const [x0,y0,x1,y1,x2,y2,x3,y3]=V2.wedge; // laptop lid top corners → (420,508),(1500,508)
 const g=ctx.createLinearGradient(0,508,0,698);
 g.addColorStop(0,`rgba(246,233,210,${0.04*a})`);g.addColorStop(1,`rgba(246,233,210,${0.14*a})`);
 ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.lineTo(x2,y2);ctx.lineTo(x3,y3);ctx.closePath();ctx.fill();
}

function drawPill(ctx,str,cx,cy,alpha){
 if(alpha<=0.001)return 0;
 const tw=measure(ctx,str,'label2',44);const w=tw+28,h=52;const x=cx-w/2,y=cy-h/2;
 ctx.save();ctx.globalAlpha=alpha*0.80;ctx.fillStyle='#12303A';rr(ctx,x,y,w,h,14);ctx.fill();ctx.restore();
 ctx.save();ctx.globalAlpha=alpha;text(ctx,str,cx,cy+15,'label2',44,'#F6E9D2','center');ctx.restore();
 return w;
}
function arrowHead(ctx,x,y,angDeg,s,col){
 ctx.save();ctx.translate(x,y);ctx.rotate(R2(angDeg));ctx.fillStyle=col;ctx.beginPath();
 ctx.moveTo(s*0.5,0);ctx.lineTo(-s*0.5,-s*0.55);ctx.lineTo(-s*0.5,s*0.55);ctx.closePath();ctx.fill();ctx.restore();
}
function drawTopLabels(ctx,t){
 const out=1-S(t,T.clearOut[0],T.clearOut[1]);
 // D4: «верх?» at the trunk, 8.90–12.40, v1 root place + v1 arrow
 const a4=S(t,T.d4In,T.d4In+0.15)*out;
 if(a4>0.001){
  drawPill(ctx,TEXT.topQ,V2.d4C[0],V2.d4C[1],a4);
  const p=S(t,T.d4In+0.05,T.d4In+0.20)*out;
  if(p>0.001){
   const [x0,y0]=V2.d4Arrow[0],[x1,y1]=V2.d4Arrow[1];const ex=lerp(x0,x1,p);
   ctx.save();ctx.globalAlpha=out;
   ctx.strokeStyle='#F6E9D2';ctx.lineWidth=STROKE.arrow;ctx.lineCap='round';ctx.lineJoin='round';
   ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(ex,y1);ctx.stroke();
   arrowHead(ctx,ex+3,y1,0,16,'#F6E9D2');
   ctx.restore();
  }
 }
 // D5: «верх?» at the tip, 9.30–12.40, centred (1180,482) + curved 4 px arrow to (992,582) over 0.25 s
 const a5=S(t,T.d5In,T.d5In+0.15)*out;
 if(a5>0.001){
  const w=drawPill(ctx,TEXT.topQ,V2.d5C[0],V2.d5C[1],a5);
  const p=S(t,T.d5In+0.05,T.d5In+0.30)*out;
  if(p>0.001){
   const P0=[V2.d5C[0]-w/2,V2.d5C[1]],P1=[V2.d5C[0]-w/2-72,V2.d5C[1]+4],P2=V2.d5To;
   const bz=u=>[(1-u)*(1-u)*P0[0]+2*u*(1-u)*P1[0]+u*u*P2[0],(1-u)*(1-u)*P0[1]+2*u*(1-u)*P1[1]+u*u*P2[1]];
   ctx.save();ctx.globalAlpha=out;ctx.strokeStyle='#F6E9D2';ctx.lineWidth=4;ctx.lineCap='round';ctx.lineJoin='round';
   ctx.beginPath();const N=16;for(let i=0;i<=N;i++){const q=bz(p*i/N);if(i===0)ctx.moveTo(q[0],q[1]);else ctx.lineTo(q[0],q[1]);}ctx.stroke();
   if(p>0.30){const e=bz(p),b=bz(Math.max(0,p-0.05));const ang=Math.atan2(e[1]-b[1],e[0]-b[0])*180/Math.PI;arrowHead(ctx,e[0],e[1],ang,13,'#F6E9D2');}
   ctx.restore();
  }
 }
}

function drawResult(ctx,t){
 const g0=V2.growStart,g1=g0+V2.growDur;
 const rg=Q(t,g0,g1);
 const r=[60,560,lerp(520,580,rg),lerp(218,446,rg)];
 const aIn=S(t,T.result,T.result+0.16);
 const aOut=1-S(t,T.resultOut[0],T.resultOut[1]);
 const a=aIn*aOut;if(a<=0.001)return;
 ctx.save();const sIn=lerp(0.94,1,S(t,T.result,T.result+0.16));ctx.globalAlpha=a;
 ctx.translate(60,560);ctx.scale(sIn,sIn);ctx.translate(-60,-560);
 drawBubbleBg(ctx,r,'ai','tl',null);
 aiLabel(ctx,r,LAY.resultX,LAY.resultLabelBase);
 text(ctx,TEXT.result[0],LAY.resultX,LAY.resultBases[0],'result',72,BUBBLE.ai.ink);
 text(ctx,TEXT.result[1],LAY.resultX,LAY.resultBases[1],'result',72,BUBBLE.ai.ink);
 if(rg>0.01){ctx.fillStyle=DIFF.divider;ctx.globalAlpha=a*rg;ctx.fillRect(LAY.resultX,LAY.resultDivider,520*Math.min(1,0.55+rg)-20,2);ctx.globalAlpha=a;}
 // E3 change list: 4 lines, each in over 0.15 s with a 10 px rise
 const bases=V2.changeBases,starts=T.change;
 for(let i=0;i<4;i++){
  const t0=starts[i];if(t<t0)continue;
  const ra=S(t,t0,t0+0.15);if(ra<=0.001)continue;
  const yOff=10*(1-Q(t,t0,t0+0.15));
  const base=bases[i]+yOff;
  ctx.save();ctx.globalAlpha=a*ra;
  if(i===0){
   text(ctx,TEXT.change[0],LAY.resultX,base,'changeSans',42,DIFF.neutral);
  }else if(i===1){
   text(ctx,TEXT.change[1],LAY.resultX,base,'diff',38,DIFF.neutral);
  }else if(i===2){
   // neutral row, burgundy accent + matching 6 px bar at the panel's left edge
   ctx.fillStyle=DIFF.minusRow;rr(ctx,LAY.resultX-16,base-34,540,46,8);ctx.fill();
   ctx.fillStyle=DIFF.minus;rr(ctx,60,base-34,6,46,3);ctx.fill();
   text(ctx,TEXT.change[2],LAY.resultX,base,'diff',38,DIFF.minus);
  }else{
   // tick path drawn over 0.18 s + green «проверка пройдена»
   const prog=clamp((t-t0)/0.18);
   const bx=LAY.resultX+2,by=base-12;
   const pts=[[0,-13,0],[10,-2,Math.hypot(10,11)],[30,-26,Math.hypot(20,24)]];
   const total=pts[1][2]+pts[2][2];let rem=total*prog;
   ctx.strokeStyle=DIFF.tick;ctx.lineWidth=STROKE.tick;ctx.lineCap='round';ctx.lineJoin='round';
   ctx.beginPath();ctx.moveTo(bx+pts[0][0],by+pts[0][1]);
   let cx=pts[0][0],cy=pts[0][1];
   for(let k=1;k<3;k++){if(rem<=0)break;const seg=pts[k][2];const u=Math.min(1,rem/seg);const nx=lerp(cx,pts[k][0],u),ny=lerp(cy,pts[k][1],u);ctx.lineTo(bx+nx,by+ny);rem-=seg;}
   ctx.stroke();
   text(ctx,TEXT.check,LAY.resultX+44,base,'diff',38,DIFF.tick);
  }
  ctx.restore();
 }
 ctx.restore();
}

function drawBubbles(ctx,t){
 // 0. request bubble → flies 5.85–6.20 → task card D1 6.20–12.40
 drawRequestCard(ctx,t);
 // D2: AI «Готово!» 5.95–7.70
 if(t>=T.doneIn&&t<T.doneOut){
  const r=V2.d2;const a=S(t,T.doneIn,T.doneIn+0.16)*(1-S(t,T.doneOut-0.15,T.doneOut));
  if(a>0.001){ctx.save();const sIn=lerp(0.94,1,S(t,T.doneIn,T.doneIn+0.16));ctx.globalAlpha=a;
   ctx.translate(r[0],r[1]+r[3]);ctx.scale(sIn,sIn);ctx.translate(-r[0],-(r[1]+r[3]));
   drawBubbleBg(ctx,r,'ai','bl',null);
   aiLabel(ctx,r,r[0]+28,r[1]+58);
   text(ctx,TEXT.done[0],r[0]+28,r[1]+r[3]-20,'bubbleShort',92,BUBBLE.ai.ink);
   ctx.restore();}
 }
 // D3: AI bubble «В задаче / не указано, / где у ёлки верх.» 7.75–12.40
 if(t>=T.reasonIn&&t<T.clearOut[1]){
  const r=V2.d3;const a=S(t,T.reasonIn,T.reasonIn+0.15)*(1-S(t,T.clearOut[0],T.clearOut[1]));
  if(a>0.001){ctx.save();const sIn=lerp(0.94,1,S(t,T.reasonIn,T.reasonIn+0.15));ctx.globalAlpha=a;
   ctx.translate(r[0],r[1]+r[3]);ctx.scale(sIn,sIn);ctx.translate(-r[0],-(r[1]+r[3]));
   drawBubbleBg(ctx,r,'ai','bl',null);
   aiLabel(ctx,r,r[0]+28,r[1]+52);
   for(let i=0;i<3;i++)text(ctx,TEXT.reason[i],r[0]+28,V2.d3Bases[i],'aiMed',64,BUBBLE.ai.ink);
   ctx.restore();}
 }
 // D6: speech to Педант 10.60–12.40
 if(t>=T.d6In&&t<T.clearOut[1]){
  const r=V2.d6;const a=S(t,T.d6In,T.d6In+0.15)*(1-S(t,T.clearOut[0],T.clearOut[1]));
  if(a>0.001){ctx.save();const sIn=lerp(0.94,1,S(t,T.d6In,T.d6In+0.15));ctx.globalAlpha=a;
   ctx.translate(r[0],r[1]);ctx.scale(sIn,sIn);ctx.translate(-r[0],-r[1]);
   drawBubbleBg(ctx,r,'team',null,V2.d6Tail);
   text(ctx,TEXT.pedant[0],V2.d6TextX,V2.d6Bases[0],'aiMed',64,BUBBLE.team.ink);
   text(ctx,TEXT.pedant[1],V2.d6TextX,V2.d6Bases[1],'aiMed',64,BUBBLE.team.ink);
   ctx.restore();}
 }
 // E1: prompt2 «Переверни, пожалуйста» 12.50–15.10 (typed 12.60–13.60, send 14.10)
 if(t>=12.50&&t<T.flip){
  const r=LAY.prompt2;const fadeIn=S(t,12.50,12.66),fadeOut=1-S(t,14.95,15.10);
  if(fadeIn*fadeOut>0.001){ctx.save();const sIn=lerp(0.94,1,S(t,12.50,12.66));ctx.globalAlpha=fadeIn*fadeOut;
   ctx.translate(r[0],r[1]);ctx.scale(sIn,sIn);ctx.translate(-r[0],-r[1]);
   drawBubbleBg(ctx,r,'team',null,null);
   const n=typed(t);const l1=TEXT.prompt2[0],l2=TEXT.prompt2[1];
   const s1=l1.slice(0,Math.min(n,l1.length));const s2=n>l1.length?l2.slice(0,n-l1.length-1):'';
   const x=r[0]+30,b1=r[1]+98,b2=b1+82;
   text(ctx,s1,x,b1,'bubble',76,BUBBLE.team.ink);text(ctx,s2,x,b2,'bubble',76,BUBBLE.team.ink);
   if(t<T.send2&&caret(t)){let cx=x,cy=b1;if(n<=l1.length){cx=x+measure(ctx,s1,'bubble',76)+4;}else{cx=x+measure(ctx,s2,'bubble',76)+4;cy=b2;}
    ctx.fillStyle=BUBBLE.caret.fill;rr(ctx,cx,cy-58,BUBBLE.caret.w,70,3);ctx.fill();}
   const dim=1-0.45*S(t,T.send2,T.send2+0.16);
   const dip=t<T.send2?S(t,T.send2-0.06,T.send2):1-Q(t,T.send2,T.send2+0.12);
   ctx.globalAlpha=fadeIn*fadeOut*dim;
   drawSendButton(ctx,LAY.prompt2Send[0],LAY.prompt2Send[1],BUBBLE.send.rSmall,1-0.12*dip);
   ctx.restore();}
 }
 // think2 14.40–15.10
 if(t>=T.think2&&t<T.flip){
  const r=LAY.think2;const a=S(t,T.think2,T.think2+0.16)*(1-S(t,14.95,15.10));
  if(a>0.001){ctx.save();const sIn=lerp(0.94,1,S(t,T.think2,T.think2+0.16));ctx.globalAlpha=a;
   ctx.translate(r[0],r[1]+r[3]);ctx.scale(sIn,sIn);ctx.translate(-r[0],-(r[1]+r[3]));
   drawBubbleBg(ctx,r,'ai','bl',null);
   drawThinkText(ctx,r,t,r[0],r[1]);
   ctx.restore();}
 }
 // E2+E3: result bubble + change list 17.25–22.50
 if(t>=T.result&&t<T.resultOut[1])drawResult(ctx,t);
 // E4: «Работает — не трогай!» 20.75–22.30
 if(t>=T.verdict&&t<T.worksOut[1]){
  const r=LAY.works;const a=S(t,T.verdict,T.verdict+0.16)*(1-S(t,T.worksOut[0],T.worksOut[1]));
  if(a>0.001){ctx.save();const sIn=lerp(0.94,1,S(t,T.verdict,T.verdict+0.16));ctx.globalAlpha=a;
   ctx.translate(r[0],r[1]);ctx.scale(sIn,sIn);ctx.translate(-r[0],-r[1]);
   drawBubbleBg(ctx,r,'team',null,LAY.worksTail);
   text(ctx,TEXT.works[0],r[0]+30,r[1]+96,'bubble',76,BUBBLE.team.ink);
   text(ctx,TEXT.works[1],r[0]+30,r[1]+96+82,'bubble',76,BUBBLE.team.ink);
   ctx.restore();}
 }
 // E4: «Зато до звезды — рукой подать!» 22.35–24.45 (fade out 0.20 s)
 if(t>=T.starLine&&t<T.starLineOut[1]){
  const r=LAY.starLine;const a=S(t,T.starLine,T.starLine+0.16)*(1-S(t,T.starLineOut[0],T.starLineOut[1]));
  if(a>0.001){ctx.save();const sIn=lerp(0.94,1,S(t,T.starLine,T.starLine+0.16));ctx.globalAlpha=a;
   ctx.translate(r[0],r[1]);ctx.scale(sIn,sIn);ctx.translate(-r[0],-r[1]);
   drawBubbleBg(ctx,r,'team',null,LAY.starLineTail);
   text(ctx,TEXT.starLine[0],r[0]+30,r[1]+92,'star',70,BUBBLE.team.ink);
   text(ctx,TEXT.starLine[1],r[0]+30,r[1]+92+70*1.08-2,'star',70,BUBBLE.team.ink);
   ctx.restore();}
 }
}

function drawThinkText(ctx,r,t,x0,y0){
 aiLabel(ctx,r,x0+28,y0+58);
 const size=76;const x=x0+28;const base=y0+130;
 const tw=measure(ctx,TEXT.think[0],'bubble',size);
 text(ctx,TEXT.think[0],x,base,'bubble',size,BUBBLE.ai.ink);
 ctx.fillStyle=BUBBLE.ai.ink;
 for(let i=0;i<3;i++){const lift=7*Math.max(0,Math.sin(PI2*(1.25*t-i*0.18)));circ(ctx,x+tw+14+6+i*20,base-8-lift,6);ctx.fill();}
}
function drawSendButton(ctx,x,y,r,scale){
 ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
 ctx.fillStyle=BUBBLE.send.down;circ(ctx,0,2.5,r);ctx.fill();
 ctx.fillStyle=BUBBLE.send.fill;circ(ctx,0,0,r);ctx.fill();
 ctx.save();circ(ctx,0,0,r);ctx.clip();ctx.fillStyle=rgba(BUBBLE.send.down,0.55);ctx.beginPath();ctx.arc(0,0,r,0.1,PI2*0.42);ctx.lineTo(0,0);ctx.closePath();ctx.fill();ctx.restore();
 const s=r/42*1.15;
 ctx.fillStyle=BUBBLE.send.arrow;
 const pts=[[-14,2],[16,-12],[5,16],[0,5]];
 ctx.beginPath();pts.forEach((p,i)=>{const px=p[0]*s,py=(p[1]-1)*s;if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);});ctx.closePath();ctx.fill();
 ctx.restore();
}

function drawScrimAndGreeting(ctx,t){
 const sa=S(t,24.70,25.00);
 if(sa>0.001){
  ctx.save();ctx.fillStyle=rgba(GREET.scrim,GREET.scrimA*sa);
  for(const [x0,y0,x1,y1] of [[1288,578,1852,988],[68,578,632,988]]){rr(ctx,x0,y0,x1-x0,y1-y0,ROOM.window.radius);ctx.fill();}
  ctx.restore();
 }
 for(const g of GREETING){
  if(t<g.t)continue;
  const str=TEXT[g.k][g.i];const a=S(t,g.t,g.t+0.30);if(a<=0.001)continue;
  const rise=12*(1-Q(t,g.t,g.t+0.30));
  const maxW=g.align==='left'?(640-g.x):GREET.maxW;
  const size=fitSize(ctx,[str],g.type,maxW);
  const col=g.c==='year'?GREET.year:g.c==='small'?GREET.small:GREET.text;
  ctx.save();ctx.globalAlpha=a;
  ctx.shadowColor=GREET.shadow;ctx.shadowBlur=8;ctx.shadowOffsetY=GREET.shadowDy;
  text(ctx,str,g.x,g.y+rise,g.type,size,col,g.align);
  ctx.restore();
 }
}

// ───────────────────────────── 13. FRAME ─────────────────────────────
const canvas=document.getElementById('c');
const ctx=canvas.getContext('2d');

function renderAt(t){
 t=clamp(t,0,FILM.DUR);
 const tP=poseTime(t);
 ctx.setTransform(1,0,0,1,0,0);
 ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
 ctx.clearRect(0,0,FILM.W,FILM.H);
 // 1. outside (fixed, real time)
 drawOutside(ctx,t);
 // 2. room group
 const m=cam(tP);
 ctx.save();
 ctx.translate(960,540);ctx.rotate(m.deg*Math.PI/180);ctx.scale(m.s,m.s);ctx.translate(-960,-540);
 const wt=W(tP);
 drawRoomShell(ctx,tP,wt);
 drawWedge(ctx,tP); // v2 C: light wedge from the laptop lid to the working window
 drawShelf(ctx);
 drawPlant(ctx,tP);
 // contact shadows
 ctx.fillStyle='rgba(8,24,30,0.32)';
 ell(ctx,960,934,176,8);ctx.fill();ell(ctx,1660,934,48,7);ctx.fill();
 for(const id of ['a','b','c','d','e']){ell(ctx,PEOPLE[id].x,934,52,7);ctx.fill();}
 // tree shadow on ceiling
 const shRx=300*S(tP,6.10,6.55);
 if(shRx>0.5){ctx.fillStyle='rgba(8,24,30,0.28)';ell(ctx,960,44,shRx,9);ctx.fill();}
 // tree wall silhouette + tree
 drawTree(ctx,tP,true);
 drawTree(ctx,tP,false,t);
 // people (a,b,e,d,c)
 for(const id of ['a','b','e','d','c'])drawPerson(ctx,id,tP,'all');
 // desk objects
 drawDesk(ctx);
 drawLaptop(ctx);
 drawStarBox(ctx,tP);
 drawStar(ctx,tP);
 // front hands: Девушка's right forearm + fingers over the star (v1 18.35–19.98 + 4.00)
 if(tP>=22.33&&tP<=23.98)drawPerson(ctx,'c',tP,'frontR');
 // mandarin on desk
 {const mp=mandarin(tP);drawMandarin(ctx,mp.x,mp.y,mp.r);}
 // light veil / glows / warm pool
 drawLights(ctx,tP,t);
 ctx.restore();
 // 3. window scrim + greeting
 drawScrimAndGreeting(ctx,tP);
 // 4. v2 working window overlay (0.00–6.15)
 drawWorkingWindow(ctx,tP);
 // 5. labels + bubbles
 drawTopLabels(ctx,tP);
 drawBubbles(ctx,tP);
 // 6. static paper grain
 ctx.drawImage(GRAIN_CANVAS,0,0);
}

window.renderAt=renderAt;
renderAt(0);
})();
