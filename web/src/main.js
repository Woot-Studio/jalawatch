import './style.css';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import {Chart, LineController, LineElement, PointElement, CategoryScale, LinearScale, Filler, Tooltip} from 'chart.js';
import {gsap} from 'gsap';
import {ScrollTrigger} from 'gsap/ScrollTrigger';
import {sonar,landscape,underwater} from './scene';
Chart.register(LineController, LineElement, PointElement, CategoryScale, LinearScale, Filler, Tooltip);
gsap.registerPlugin(ScrollTrigger);
const dataUrl = (name)=>`${import.meta.env.BASE_URL}data/${name}`;
const fmt=new Intl.NumberFormat('en-US').format;
function tooltipText(text){
 const content=document.createElement('span');
 content.textContent=text;
 return content;
}
const shortDate=s=>new Date(s+'T00:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short'});
const note='estimate, needs field validation';
const app=document.querySelector('#app');
app.innerHTML=`
<a class="skip-link" href="#main-content">Skip to main content</a>
<header id="nav"><a href="#hero" class="place">Jatiluhur Reservoir <span>Purwakarta, West Java</span></a><nav aria-label="Main navigation"><a href="#dashboard">Dashboard</a><a href="#features">Features</a></nav><a href="#hero" class="wordmark">${sonar} JALAWATCH</a><nav><a href="#about">About the data</a></nav><a class="pill small" href="#downloads">Download data <span>↗</span></a></header>
<main id="main-content" tabindex="-1"><section id="hero" class="section hero">${landscape()}<div class="hero-copy"><h1>Watching Jatiluhur’s fish cages<br><em>from orbit</em></h1><p>Estimating the number and density of floating net cages with NISAR <br>radar, which can see straight through the clouds.</p><a class="pill" href="#dashboard">View dashboard <span>↗</span></a></div><div class="hero-foot"><span>NASA Space Apps 2026 concept</span><a href="#plunge">Scroll to dive in <b>↓</b></a><span data-provenance>${note}</span></div></section>
<section id="plunge" class="section plunge"><div class="waterline"></div>${underwater()}<div class="plunge-copy"><h2>Radar sees through clouds<br><em>and haze.</em></h2><p>A calm surface still has a story to tell. <br>Spotting the traces of fish cages helps protect Jatiluhur.</p><div class="orbit-line"><span>NISAR</span><i></i><span>Jatiluhur</span></div></div><a href="#dashboard" class="section-next">See what was detected <span>↓</span></a></section>
<section id="dashboard" class="section dashboard"><div class="section-heading"><div><h2>Jatiluhur, under watch.</h2><p data-provenance>${note}</p></div><a class="pill small" id="export" download href="${dataUrl('counts.csv')}">Export report <span>↗</span></a></div><p id="load-error" role="alert"></p><div class="dashboard-grid"><article class="map-card glass"><div class="map-heading"><div><h3>Estimated density map</h3><span data-product></span></div><div class="legend"><span class="green">Safe</span><span class="yellow">Watch</span><span class="red">Over limit</span></div></div><div class="map-scene"><div id="map" aria-label="Map of zones and candidate fish cages in Jatiluhur Reservoir"></div><div class="sonar-sweep"></div><div class="map-caption">Jatiluhur Reservoir <span>6°33′ S · 107°20′ E</span></div></div><div class="date-control"><div><label for="date-slider">Acquisition date · <strong id="current-date"></strong></label><span id="date-position"></span></div><input id="date-slider" type="range" aria-label="Acquisition date" min="0" max="6" value="0" step="1"/><div class="date-ticks"></div></div></article><aside class="dashboard-side"><article class="glass total-card"><div class="card-top"><h3>Estimated total cages</h3><span class="example" id="snapshot-badge"></span></div><div class="total-row"><strong id="total"></strong><span id="delta"></span></div><p>${note}</p></article><article class="glass zone-card"><div class="card-top"><h3>My zone</h3><select id="zone-select" aria-label="Choose my zone"></select></div><div id="my-zone"></div><div class="chart-mode"><button aria-pressed="true" data-trend="zone">Zone trend</button><button aria-pressed="false" data-trend="total">Reservoir total</button></div><div class="zone-chart"><canvas id="trend" aria-label="Estimate trend for the selected zone" role="img"></canvas></div></article><article class="glass over-card"><div class="card-top"><h3>Zones over limit</h3><span id="over-count"></span></div><p>Illustrative capacity limits · pick a zone to view it on the map</p><div id="zone-list"></div></article></aside></div><div class="dashboard-footer"><span>Each dot is a candidate cage block, not a single cage.</span><span>Automated radar estimate · not a basis for policy decisions</span></div></section>
<section id="features" class="section features">${underwater()}<div class="section-heading centered"><h2>What <em>JalaWatch</em> can do</h2><p>Four tools for the fisheries office, reservoir managers, and everyone who looks after it.</p></div><div class="carousel-window"><div id="carousel" tabindex="0" role="region" aria-label="JalaWatch features, use the arrow keys to switch"></div></div><div class="carousel-controls"><button id="prev" aria-label="Previous feature">←</button><div id="carousel-dots"></div><button class="next" id="next" aria-label="Next feature">→</button></div><p class="feature-note" data-provenance>${note}</p></section>
<section id="about" class="section about"><div class="section-heading"><div><h2>From signal to story.</h2><p>About the data and how we read it.</p></div><span class="outline-chip" data-product></span></div><div class="about-grid"><div class="radar-visual"><img id="density-image" alt="Estimated fish cage density map of Jatiluhur Reservoir"/><div class="radar-orbit"></div><span id="density-caption"></span><small>estimate, needs field validation</small></div><div class="method"><h3>Nine steps to read Jatiluhur</h3><ol class="pipeline">${['Read HHHH / HVHV with h5py','Clip to the reservoir polygon','Convert to dB','Speckle filter','Water mask','Bright-target threshold','Cluster into cage blocks','Estimate count & area per zone','Build the density grid'].map((s,i)=>`<li style="--step:${i}"><span>${String(i+1).padStart(2,'0')}</span>${s}</li>`).join('')}</ol><p class="pipeline-caption">Offline batch processing · no server, no database</p></div></div><div class="about-bottom"><div class="validation"><span class="outline-chip">Needs validation</span><h3>Radar gives the clues.<br>The field gives the certainty.</h3><p>Our hypothesis: calm water looks dark on radar, while fish cages can show up as bright spots. Every estimate needs a visual check against Google Earth imagery and still requires field validation.</p></div><div id="downloads"><h3>Download processed data</h3><p id="download-provenance">${note}</p><div class="download-links"><a download href="${dataUrl('counts.csv')}"><span><b>CSV</b>Count & area per date and zone</span><span>↓</span></a><a download href="${dataUrl('cages.geojson')}"><span><b>GeoJSON</b>Candidate points & cage blocks</span><span>↓</span></a><a id="download-png" download><span><b>PNG</b>Density grid visualization</span><span>↓</span></a><a id="download-tif" download><span><b>GeoTIFF</b>Georeferenced density grid</span><span>↓</span></a></div></div></div><footer><a class="wordmark" href="#hero">${sonar} JALAWATCH</a><span>NASA Space Apps 2026 concept</span><span id="source-credit"></span><a href="#hero">Back to the surface ↑</a></footer></section></main>`;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const statusColor=s=>s==='Safe'?'#67D9AB':s==='Watch'?'#F3D56C':'#FF5277';
let map, zonesLayer, dotsLayer, blockLayer, chart, current=0, trendMode='zone';
try {
 const [data,zones,cages,reservoir]=await Promise.all(['summary.json','zones.geojson','cages.geojson','reservoir.geojson'].map(async f=>{const r=await fetch(dataUrl(f));if(!r.ok)throw Error(f);return r.json()}));
 const snapshots=data.snapshots;
 const initialZones=snapshots[0].zones;
 let selectedZone=initialZones[0].id;
 document.querySelector('#date-slider').max=snapshots.length-1;if(snapshots.length<2)document.querySelector('#date-slider').disabled=true;
 document.querySelector('.date-ticks').innerHTML=snapshots.map(s=>`<span>${shortDate(s.date)}</span>`).join('');
 document.querySelector('#zone-select').replaceChildren(...initialZones.map(z=>new Option(z.name,z.id)));
 const source=data.label;
 const product=data.synthetic?'Synthetic radar data':'NISAR L2 GCOV · HH / HV';
 document.querySelectorAll('[data-product]').forEach(el=>el.textContent=product);
 document.querySelector('#source-credit').textContent=data.synthetic?'Synthetic demonstration data':'Radar data: NASA / ISRO · Access: ASF';
 const densityDate=snapshots.find(s=>'density-'+s.date===data.density)?.date;
 const fullDate=date=>shortDate(date)+' '+date.slice(0,4);
 const densityLabel=densityDate?source+' · '+fullDate(densityDate):source;
 document.querySelector('#density-caption').textContent=densityLabel;
 document.querySelector('#download-provenance').textContent=source+' · '+(data.note||note);
 document.querySelector('#density-image').alt='Estimated fish cage density map of Jatiluhur Reservoir · '+densityLabel;
 document.querySelector('#density-image').src=dataUrl(data.density+'.png');
 document.querySelector('#download-png').href=dataUrl(data.density+'.png');
 document.querySelector('#download-tif').href=dataUrl(data.density+'.tif');
 map=L.map('map',{zoomControl:false,attributionControl:false,scrollWheelZoom:false,zoomSnap:.25,minZoom:10,maxZoom:16});
 L.control.zoom({position:'bottomright'}).addTo(map);
 L.geoJSON(reservoir,{style:{color:'#7F9BD9',weight:1.5,fillColor:'#2B46AE',fillOpacity:.5}}).addTo(map);
 // Local vector basemap: no network tiles, matching the illustrative radar scene.
 const bounds=L.geoJSON(reservoir).getBounds();map.fitBounds(bounds,{padding:[25,12]});
 L.control.attribution({prefix:false}).addAttribution((data.synthetic?'Illustrative reservoir outline':'Reservoir outline: NISAR radar mask')+' · Zones & capacity limits are illustrative').addTo(map);
 zonesLayer=L.geoJSON(zones,{style:()=>({weight:1,fillOpacity:.12}),onEachFeature:(f,layer)=>{layer.on('click',()=>chooseZone(f.properties.id));layer.bindTooltip(tooltipText(f.properties.name),{className:'zone-tooltip',sticky:true});}}).addTo(map);
 dotsLayer=L.layerGroup().addTo(map);blockLayer=L.layerGroup().addTo(map);
 const spansYears=snapshots.some(s=>s.date.slice(0,4)!==snapshots[0].date.slice(0,4));
 const trendDate=spansYears?fullDate:shortDate;
 chart=new Chart(document.querySelector('#trend'),{type:'line',data:{labels:snapshots.map(s=>trendDate(s.date)),datasets:[{data:[],borderColor:'#67D9AB',backgroundColor:'#67D9AB18',fill:true,borderWidth:2,pointRadius:2,tension:.3}]},options:{locale:'en-US',responsive:true,maintainAspectRatio:false,animation:reduced?false:{duration:400},plugins:{tooltip:{callbacks:{label:ctx=>`${fmt(ctx.raw)} estimated cages`}}},scales:{x:{ticks:{color:'#A8ACD2',font:{size:9},maxTicksLimit:4},grid:{display:false}},y:{ticks:{color:'#A8ACD2',font:{size:9},maxTicksLimit:3},grid:{color:'#ffffff0d'}}}}});
 function chooseZone(id){
  const layer=zonesLayer.getLayers().find(l=>String(l.feature.properties.id)===String(id));
  selectedZone=layer.feature.properties.id;
  document.querySelector('#zone-select').value=String(selectedZone);
  map.fitBounds(layer.getBounds(),{padding:[50,35],maxZoom:13,animate:!reduced});
  update(current,false);
 }
 function update(index,animate=true){
  current=Number(index);const snap=snapshots[current],first=snapshots[0];
  const acquisitionDate=fullDate(snap.date);
  const snapshotLabel=source+' · '+acquisitionDate;
  document.querySelector('#snapshot-badge').textContent=snapshotLabel;
  document.querySelectorAll('[data-provenance]').forEach(el=>el.textContent=snapshotLabel+' · '+(data.note||note));
  document.querySelector('#current-date').textContent=acquisitionDate;
  document.querySelector('#date-slider').setAttribute('aria-valuetext',acquisitionDate);
  document.querySelector('#date-position').textContent=`${current+1} / ${snapshots.length}`;
  const delta=snap.total-first.total;document.querySelector('#delta').textContent=current>0?`${delta>0?'+':''}${fmt(delta)} since ${shortDate(first.date)}`:(snapshots.length<2?'Single acquisition · '+fullDate(snap.date):'Baseline date');
  const total=document.querySelector('#total');
  gsap.killTweensOf(total);if(animate&&!reduced){const state={n:Number(total.dataset.value||0)};gsap.to(state,{n:snap.total,duration:1.1,ease:'power2.out',onUpdate:()=>total.textContent=fmt(Math.round(state.n))});}else total.textContent=fmt(snap.total);total.dataset.value=snap.total;
  zonesLayer.eachLayer(layer=>{const z=snap.zones.find(z=>z.id===layer.feature.properties.id);layer.setStyle({color:statusColor(z.status),fillColor:statusColor(z.status),fillOpacity:z.id===selectedZone?.28:.1,weight:z.id===selectedZone?2:1,className:z.status==='Over limit'?'zone-over':''});layer.getElement()?.classList.toggle('zone-over',z.status==='Over limit');});
  dotsLayer.clearLayers();blockLayer.clearLayers();
  cages.features.filter(f=>f.properties.date===snap.date).forEach(f=>{const z=snap.zones.find(z=>z.id===f.properties.zone);if(f.properties.kind==='point'){L.circleMarker([f.geometry.coordinates[1],f.geometry.coordinates[0]],{radius:2.3,stroke:false,fillColor:statusColor(z.status),fillOpacity:.85,className:'cage-dot'}).bindTooltip(tooltipText(`${z.name} · ${fmt(f.properties.count)} estimated cages`)).addTo(dotsLayer);}else L.geoJSON(f,{style:{color:statusColor(z.status),weight:.6,fillOpacity:.14,interactive:false}}).addTo(blockLayer);});
  const mine=snap.zones.find(z=>z.id===selectedZone),original=first.zones.find(z=>z.id===selectedZone);
  document.querySelector('#my-zone').innerHTML=`<div class="my-zone-stats"><strong>${fmt(mine.count)} <small>cages</small></strong><span style="color:${statusColor(mine.status)}">${mine.status}</span></div><p>${fmt(mine.density)} cages/ha ${snapshots.length<2?'<span>· block area '+fmt(Math.round(mine.area_m2/1e4*10)/10)+' ha</span>':`<span>· ${mine.count-original.count>=0?'+':''}${fmt(mine.count-original.count)} since ${shortDate(first.date)}</span>`}</p>`;
  chart.data.datasets[0].data=snapshots.map(s=>trendMode==='total'?s.total:s.zones.find(z=>z.id===selectedZone).count);
  const scope=trendMode==='total'?'Reservoir total':mine.name;
  const estimates=chart.data.datasets[0].data.map((count,i)=>`${chart.data.labels[i]}: ${fmt(count)}`);
  chart.canvas.setAttribute('aria-label',`${scope} estimated cages. ${estimates.join('; ')}.`);
  chart.data.datasets[0].pointRadius=snapshots.map((_,i)=>i===current?5:1.5);chart.update();
  const over=snap.zones.filter(z=>z.count>z.limit);document.querySelector('#over-count').textContent=`${over.length} ${over.length===1?'zone':'zones'}`;
  const zoneList=document.querySelector('#zone-list');
  if(!over.length){
   zoneList.innerHTML='<p>No zones over the limit.</p>';
  }else{
   zoneList.replaceChildren(...over.map(z=>{
    const button=document.createElement('button');
    button.dataset.zone=z.id;
    button.onclick=event=>{
     const restoreFocus=event.detail===0&&document.activeElement===button;
     chooseZone(z.id);
     if(restoreFocus){
      zoneList.querySelector(`button[data-zone="${CSS.escape(button.dataset.zone)}"]`)?.focus({preventScroll:true});
     }
    };
    const name=document.createElement('span');
    name.append(document.createElement('i'),z.name);
    const counts=document.createElement('span');
    const limit=document.createElement('small');
    limit.textContent=`/ ${fmt(z.limit)}`;
    counts.append(`${fmt(z.count)} `,limit,' ↗');
    button.append(name,counts);
    return button;
   }));
  }
 }
 document.querySelectorAll('[data-trend]').forEach(b=>b.onclick=()=>{trendMode=b.dataset.trend;document.querySelectorAll('[data-trend]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));update(current,false)});
 document.querySelector('#zone-select').onchange=e=>chooseZone(e.target.value);
 document.querySelector('#date-slider').oninput=e=>update(e.target.value);
 update(0,false);
 ScrollTrigger.create({trigger:'#dashboard',start:'top 70%',once:true,onEnter:()=>{document.querySelector('#total').dataset.value=0;update(current,true)}});
}catch(error){
 console.error(error);
 document.querySelectorAll('.dashboard-grid, .dashboard-footer').forEach(el=>el.hidden=true);
 document.querySelector('#load-error').textContent='Dashboard data could not load. Reload the page to try again.';
}
const cards=[
 ['Cage count','See the estimated number of cages per date and per zone.','HH / HV → cage estimate','count'],
 ['Density map','Spot zones that are safe, on watch, or estimated to be over the limit.','Green · Yellow · Red','grid'],
 ['Compare dates','See where cages were added or removed between acquisitions.','Active once there are ≥2 acquisitions','compare'],
 ['Export report','Download CSV and maps for meetings, research, or follow-up.','CSV · GeoJSON · PNG','report']];
function illustration(type){if(type==='count')return `<div class="mini-count">34,248<small>estimated cages</small><div class="mini-bars">${[40,65,50,80,73,95,100].map(n=>`<i style="height:${n}%"></i>`).join('')}</div></div>`;if(type==='grid')return `<div class="mini-grid">${Array.from({length:25},(_,i)=>`<i style="--c:${['#67D9AB','#F3D56C','#FF5277'][i%7===0?2:i%3===0?1:0]}"></i>`).join('')}</div>`;if(type==='compare')return `<div class="mini-map back"></div><div class="mini-map front">${Array.from({length:17},(_,i)=>`<i style="left:${12+(i*23)%75}%;top:${12+(i*13)%75}%"></i>`).join('')}</div>`;return `<div class="mini-report"><i></i><i></i><i></i><svg viewBox="0 0 100 65"><path d="M5 55L25 44 45 48 65 24 85 12" fill="none" stroke="#FF5277" stroke-width="3"/></svg><span>CSV / GeoJSON</span></div>`}
document.querySelector('#carousel').innerHTML=cards.map((c,i)=>`<article class="feature-card" data-index="${i}"><span class="feature-number">0${i+1}</span><div class="feature-illustration">${illustration(c[3])}</div><h3>${c[0]}</h3><p>${c[1]}</p><small>${c[2]}</small></article>`).join('');
document.querySelector('#carousel-dots').innerHTML=cards.map((_,i)=>`<button aria-label="View feature ${i+1}" data-slide="${i}"></button>`).join('');
let active=2;
function slide(next){active=(next+4)%4;document.querySelectorAll('.feature-card').forEach((card,i)=>{let offset=(i-active+4)%4;if(offset===3)offset=-1;const center=offset===0;gsap.to(card,{x:offset*345,scale:center?1.2:.8,opacity:center?1:Math.abs(offset)===1?.6:0,duration:reduced?0:.8,ease:'elastic.out(1,.7)',pointerEvents:Math.abs(offset)<2?'auto':'none'});card.classList.toggle('active',center);card.setAttribute('aria-hidden',Math.abs(offset)>1);});document.querySelectorAll('[data-slide]').forEach((b,i)=>{const current=i===active;b.classList.toggle('active',current);b.setAttribute('aria-current',current)});}
document.querySelector('#prev').onclick=()=>slide(active-1);document.querySelector('#next').onclick=()=>slide(active+1);document.querySelectorAll('[data-slide]').forEach(b=>b.onclick=()=>slide(Number(b.dataset.slide)));document.querySelectorAll('.feature-card').forEach(c=>c.onclick=()=>slide(Number(c.dataset.index)));slide(active);
document.querySelector('#carousel').addEventListener('keydown',e=>{if(e.key==='ArrowRight')slide(active+1);if(e.key==='ArrowLeft')slide(active-1)});
const sections=[...document.querySelectorAll('main>section')];
const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){document.querySelector('#nav').classList.toggle('is-deep',e.target.id!=='hero');document.querySelectorAll('header a').forEach(a=>a.classList.toggle('current',a.hash===`#${e.target.id}`));}}),{threshold:.5});sections.forEach(s=>observer.observe(s));
if(!reduced){
 gsap.to('.mountain-back',{y:90,ease:'none',scrollTrigger:{trigger:'#hero',start:'top top',end:'bottom top',scrub:true}});
 gsap.to('.hero-copy',{y:180,opacity:0,ease:'none',scrollTrigger:{trigger:'#hero',start:'20% top',end:'bottom 30%',scrub:true}});
 gsap.fromTo('.waterline',{height:180,y:0},{height:0,y:-100,ease:'none',scrollTrigger:{trigger:'#plunge',start:'top bottom',end:'top top',scrub:true}});
 gsap.fromTo('.plunge-copy',{y:100,opacity:0},{y:-30,opacity:1,scrollTrigger:{trigger:'#plunge',start:'top 60%',end:'top top',scrub:true}});
 gsap.to('.nets',{y:90,ease:'none',scrollTrigger:{trigger:'#plunge',start:'top bottom',end:'bottom top',scrub:true}});
 gsap.from('.pipeline li',{opacity:.25,stagger:.15,duration:.6,scrollTrigger:{trigger:'.pipeline',start:'top 75%'}});
}
