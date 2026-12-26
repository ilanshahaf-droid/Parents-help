// Event handlers that used to be written inside the HTML (on...="..."), moved here so the page can forbid inline code.
// Static ones are bound by data-csp-h; ones in HTML that scripts build later are bound by their exact code text (table T).
(function(){
var H = [
];
var T = [
  function(event){ newGuide() },
  function(event){ showSettings() },
  function(event){ editGuide(this.dataset.p0) },
  function(event){ share(this.dataset.gid, this.dataset.gtitle) },
  function(event){ showList() },
  function(event){ if(confirm('לצאת ולמחוק את קוד העריכה מהמכשיר?')){ls.set('editKey','');KEY='';start()} },
  function(event){ leave() },
  function(event){ share(this.dataset.p2, G.title) },
  function(event){ delGuide() },
  function(event){ addStep() },
  function(event){ document.getElementById('multi').click() },
  function(event){ moveStep(JSON.parse(this.dataset.p3),-1) },
  function(event){ moveStep(JSON.parse(this.dataset.p4),1) },
  function(event){ dupStep(JSON.parse(this.dataset.p5)) },
  function(event){ delStep(JSON.parse(this.dataset.p6)) },
  function(event){ setTool(JSON.parse(this.dataset.p7),this.dataset.p8) },
  function(event){ pickImg(JSON.parse(this.dataset.p9)) },
  function(event){ G.steps[JSON.parse(this.dataset.p10)].marks=[];dirty=true;redraw(JSON.parse(this.dataset.p11)) },
  function(event){ G.steps[JSON.parse(this.dataset.p12)].img='';G.steps[JSON.parse(this.dataset.p13)].marks=[];dirty=true;renderSteps() },
  function(event){ pickImg(JSON.parse(this.dataset.p14)) },
  function(event){ G.steps[JSON.parse(this.dataset.p15)].text=this.value;dirty=true },
  function(event){ G.steps[JSON.parse(this.dataset.p16)].tip=this.value;dirty=true },
  function(event){ aiStep(JSON.parse(this.dataset.p17), this) },
  function(event){ G.steps[JSON.parse(this.dataset.p18)].marks[JSON.parse(this.dataset.p19)].r=this.value/100;dirty=true;redraw(JSON.parse(this.dataset.p20)) },
  function(event){ editLabel(JSON.parse(this.dataset.p21)) },
  function(event){ G.steps[JSON.parse(this.dataset.p22)].marks.splice(JSON.parse(this.dataset.p23),1);sel=null;dirty=true;redraw(JSON.parse(this.dataset.p24)) },
];
function wrap(el, f){ return function(e){ if(f.call(el, e) === false) e.preventDefault(); }; }
function bind(el){ (el.getAttribute("data-csp-h")||"").split(" ").forEach(function(p){ if(!p) return; var i=p.indexOf(":");
  el.addEventListener(p.slice(0,i), wrap(el, H[+p.slice(i+1)])); }); el.removeAttribute("data-csp-h"); }
function fix(el){ if(el.hasAttribute && el.hasAttribute("data-csp-h")) bind(el);
  for(var i = el.attributes ? el.attributes.length - 1 : -1; i >= 0; i--){ var a = el.attributes[i];
    if(a.name.slice(0,11) === "data-csp-on"){ var f = T[+a.value]; el.removeAttribute(a.name); if(f) el.addEventListener(a.name.slice(11), wrap(el, f)); } } }
function sweep(root){ fix(root); if(root.querySelectorAll) root.querySelectorAll("*").forEach(fix); }
new MutationObserver(function(ms){ ms.forEach(function(m){ m.addedNodes.forEach(function(n){ if(n.nodeType === 1) sweep(n); });
  if(m.type === "attributes" && m.target.nodeType === 1) fix(m.target); }); }).observe(document.documentElement, { childList: true, subtree: true });
if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", function(){ sweep(document.documentElement); }); else sweep(document.documentElement);
})();
