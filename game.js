"use strict";

const el = (id) => document.getElementById(id);
const canvas = el("flight");
const ctx = canvas.getContext("2d");
const panelFace = window.getComputedStyle?.(canvas).getPropertyValue("--panel-face").trim() || "monospace";
const eagleSide = new Image();
const eagleBank = new Image();
eagleBank.src = "sprites/eagle-bank.webp";
const eagleHero = new Image();
eagleSide.src = "sprites/eagle-side.webp";
eagleHero.src = "sprites/eagle-hero.webp";
const departure = 185;
const sectors = [
  {
    name:"Crater Belt", pickup:2750, base:5580, floor:510,
    skyline:[-25, 29, -43, -82, 9, -19, 14, -51, -27, 17],
    hazards:["rock","rock","rock","mast"],
    warning:"Crater Belt. Watch for drifting rocks and stay clear of survey masts."
  },
  {
    name:"Relay Corridor", pickup:3350, base:6770, floor:517,
    skyline:[-46, -108, -70, 8, 26, -38, -115, -82, -32, 10],
    hazards:["mast","satellite","rock","satellite"],
    warning:"Relay Corridor. Watch for low communications masts and tumbling satellites."
  },
  {
    name:"Meteor Run", pickup:4050, base:8150, floor:515,
    skyline:[-30, 25, -73, -126, -56, 10, -93, -45, 20, -62],
    hazards:["meteor","rock","meteor","mast","satellite"],
    warning:"Meteor Run. Watch for fast meteors crossing your flight path."
  }
];
const moonbaseName = "Moonbase Alpha";
const wasteRoute = {
  name:"Waste Transfer", pickup:790, base:2210, floor:514,
  skyline:[-18,-45,-70,-29,12,-61,-28,12,-38,-17],
  hazards:["mast","rock"],
  warning:"Hover above a canister. Hold Lower hook (Q), then Raise hook (E)."
};
const specialRoutes = {
  night: {
    name:"Long Night", pickup:1880, base:3510, floor:510,
    skyline:[-36,-102,-142,-116,-57,7,23,27,12,5], hazards:["rock"],
    warning:"Lights on. The crew beacon pings every five seconds. Watch the crater walls."
  },
  tow: {
    name:"Drifting Eagle", pickup:1200, base:3160, floor:514,
    skyline:[-32,-61,-86,-32,20,-26,-58,-19,3,0], hazards:["rock","mast"],
    warning:"Locate the disabled Eagle. Match its velocity and approach from above-right."
  },
  signal: {
    name:"False Beacon", pickup:2240, base:3710, floor:514,
    skyline:[-26,-63,-48,10,-11,-57,-82,-24,8,0], hazards:["rock"],
    warning:"An alien probe is broadcasting copies of the distress call. Scan the signals."
  },
  escort: {
    name:"First Contact", pickup:840, base:3080, floor:512,
    skyline:[-41,-62,-14,8,-32,-82,-101,-33,14,0], hazards:["rock","mast"],
    warning:"A refugee shuttle is requesting safe passage. Approach from above, then fly ahead."
  }
};

const missionBriefs = {
  rescue:["FLIGHT BRIEFING","Bring them home.","Fly three rescue routes. Land softly, wait for all four astronauts to board, then ferry them to Moonbase Alpha.","Launch Eagle"],
  waste:["WASTE TRANSFER","Race the clock.","Move two unstable nuclear-waste canisters to the isolation zone. Hold Lower hook (Q), then Raise hook (E). Set each canister down gently and use Release load (X).","Start transfer"],
  night:["LONG NIGHT","Follow the signal.","Descend into a crater in darkness. Your landing lights reveal the terrain ahead. Watch and listen for the crew beacon, then return to Moonbase Alpha.","Launch Eagle"],
  tow:["DRIFTING EAGLE","Bring the ship back.","Match the disabled Eagle’s speed. Fly about one ship length to its right and slightly above, then tap Attach tow (F). Deliver it to the recovery pad without colliding.","Launch Eagle"],
  signal:["FALSE BEACON","Trust the scan.","An alien probe is imitating Alpha’s distress beacon. Fly within 190 m of a beacon and tap Scan signal (F). Locate the real crew, then bring them home.","Launch Eagle"],
  escort:["FIRST CONTACT","Guide them home.","An alien refugee shuttle needs a guide. Approach from above, then fly ahead and stay inside its escort band. Guide it to Alpha, then land to complete first contact.","Launch Eagle"]
};

const beaconPeriod=5;
const recoveryClearance=105;
const towRestLength=145;
const wasteTimeLimit = 145;
const winchMin = 8;
const winchMax = 127;
const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const stars = Array.from({length:105}, (_, i) => ({
  x: ((i * 431 + i * i * 29) % 1279) / 1279,
  y: ((i * 157 + i * i * 17) % 997) / 997,
  r: .4 + (i % 5) * .22
}));
const heldKeys = new Map();
const pointers = new Map();
const controls = [...document.querySelectorAll("[data-control]")];
const keys = {ArrowLeft:"left",KeyA:"left",ArrowRight:"right",KeyD:"right",ArrowUp:"thrust",KeyW:"thrust",Space:"thrust",ArrowDown:"brake",KeyS:"brake",KeyQ:"lower",KeyE:"raise"};
let mode = "ready";
let mission = "rescue";
let winch, encounter;
let canisters = [];
let stage = 1;
let sector, pickup, base, length, terrain;
let rescued = 0;
let best = 0;
try { best = Math.max(0, Number(localStorage.getItem("eagle-best")) || 0); } catch {}
let ship, obstacles, effects, crew, aboard, boarding, lastPad, clock, camera;
let crash;
let lastTime = 0;
let elapsed = 0;
let audio, sound = false;
let hudTime = 0;
let viewWidth = 900;
let viewHeight = 540;
let dpr = 1;

function ground(x) {
  for (let i = 1; i < terrain.length; i++) {
    const [right, y2] = terrain[i];
    if (x <= right) {
      const [left, y1] = terrain[i - 1];
      return y1 + (y2 - y1) * (x - left) / (right - left);
    }
  }
  return terrain.at(-1)[1];
}

function buildTerrain() {
  const floor = sector.floor;
  const points = [[0,floor],[320,floor]];
  const legs = [[320,pickup-150],[pickup+150,base-150]];
  for (let leg=0; leg<legs.length; leg++) {
    const [start,end] = legs[leg];
    const profile=mission==="night" && leg===1 ? [...sector.skyline].reverse() : sector.skyline;
    profile.forEach((rise,index) => {
      const fraction = (index+1)/(sector.skyline.length+1);
      points.push([start+(end-start)*fraction,floor+rise]);
    });
    points.push([end,floor]);
    if (leg===0) points.push([pickup+150,floor]);
  }
  points.push([length,floor]);
  return points;
}

function buildHazards() {
  const hazards = [];
  for (const [start,end] of [[departure,pickup],[pickup,base]]) {
    for (let x=start+540; x<end-420; x+=375) {
      const index = hazards.length;
      const kind = sector.hazards[index%sector.hazards.length];
      const height = 93 + (index%3)*31;
      hazards.push({
        kind,x,height,floor:ground(x),phase:index*1.8,
        y:205 + (index*47)%205,
        r:kind==="meteor" ? 12 : kind==="satellite" ? 25 : 15+(index%4)*4
      });
    }
  }
  return hazards;
}

function prepare() {
  sector=mission==="waste" ? wasteRoute : specialRoutes[mission] ?? sectors[stage-1];
  ({pickup,base} = sector);
  length = base + 310;
  terrain = buildTerrain();
  obstacles = buildHazards();
  ship = {x:departure,y:ground(departure)-20,vx:0,vy:0,fuel:100,hull:100,angle:0,bank:0,invulnerable:0};
  effects = [];
  crash = null;
  crew = Array.from({length:4}, (_, i) => ({
    x:pickup + 86 + 14*i, pace:41 + 2*(i%3), phase:0, moving:false, boarded:false, facing:-1
  }));
  winch = {length:winchMin, angle:0, swing:0, load:null, delivered:0, holdoff:0, previousY:null};
  canisters = mission === "waste" ? [-59,58].map(offset => ({
    x:pickup+offset, y:sector.floor-12, delivered:false
  })) : [];
  aboard = 0;
  boarding = false;
  lastPad = "START";
  clock = 0;
  encounter={
    nextPing:0, pulseUntil:0, scanned:new Set(), verified:false,
    target:{x:pickup,y:mission==="tow" ? 265 : 185,vx:0,vy:0},
    attached:false, recovered:false, following:false
  };
  camera = 0;
  syncHud();
}

function crewMission() { return mission==="rescue" || mission==="night" || mission==="signal"; }
function carrying() { return crewMission() && aboard===crew.length; }

function signalPositions() { return [pickup-880,pickup-430,pickup,pickup+540]; }

function destination() {
  if (crewMission()) {
    if (carrying()) return {x:base,label:moonbaseName};
    if (mission==="signal" && !encounter.verified) {
      return {x:signalPositions().find(x=>!encounter.scanned.has(x)) ?? pickup,label:"UNVERIFIED SIGNAL"};
    }
    return {x:pickup,label:mission==="night" ? "DISTRESS PING" : "PICKUP"};
  }
  if (mission==="tow" || mission==="escort") {
    const atBase=encounter.attached || encounter.recovered || encounter.following;
    return atBase ? {x:base,label:mission==="tow" ? "RECOVERY PAD" : moonbaseName}
      : {x:encounter.target.x,label:mission==="tow" ? "DISABLED EAGLE" : "ALIEN SHUTTLE"};
  }
  if (winch.load) return {x:base,label:"ISOLATION PAD"};
  return {x:canisters.find(crate=>!crate.delivered)?.x ?? base,label:"CANISTERS"};
}

function selectMission(value) {
  if (!Object.hasOwn(missionBriefs,value) || value===mission) return;
  mission=value;
  mode="ready";
  stage=1;
  rescued=0;
  clearInput();
  prepare();
  document.body?.removeAttribute("data-flight-active");
  el("pause").disabled=true;
  el("mission-select").value=mission;
  el("winch-controls").hidden=mission!=="waste";
  el("mission-action").hidden=mission!=="tow" && mission!=="signal";
  el("mission-action-label").textContent=mission==="tow" ? "Attach tow" : "Scan signal";
  el("route-destination").textContent=mission==="waste" ? "Isolation Zone" : moonbaseName;
  overlay(...missionBriefs[mission]);
  if (mission!=="rescue") el("brief").dataset.state="mission-ready";
  comms("Flight Control standing by.");
}

function comms(message) { el("radio").textContent = message; }
function clearInput() { heldKeys.clear(); pointers.clear(); showInputs(); }
function active(control) { return [...heldKeys.values(), ...pointers.values()].includes(control); }
function showInputs() { controls.forEach((button) => button.classList.toggle("active", active(button.dataset.control))); }

function overlay(label, title, copy, button) {
  el("brief-label").textContent = label;
  el("brief-title").textContent = title;
  el("brief-copy").textContent = copy;
  el("launch").textContent = button;
  el("brief").dataset.state = mode;
  el("brief").hidden = false;
}

function begin() {
  if (mode === "complete") {
    stage = mission === "rescue" && stage < sectors.length ? stage + 1 : 1;
    if (stage === 1) rescued = 0;
    prepare();
  } else if (mode !== "paused") {
    prepare();
  }
  mode = "flight";
  document.body?.setAttribute("data-flight-active","true");
  elapsed = 0;
  clearInput();
  el("brief").hidden = true;
  el("pause").disabled = false;
  el("pause").textContent = "Pause";
  comms(mission === "waste" && winch.load ? "Canister secured. Head to the isolation zone."
    : carrying() ? `Crew aboard. Proceed to ${moonbaseName}.`
    : boarding ? "Hold on the pad until all four astronauts are aboard."
    : sector.warning);
  clickTone(440, .1);
}

function togglePause() {
  if (mode === "paused") { begin(); return; }
  if (mode !== "flight") return;
  mode = "paused";
  clearInput();
  el("pause").textContent = "Resume";
  overlay("FLIGHT PAUSED", "Holding position.", "Your flight will resume from here.", "Resume flight");
  comms("Flight paused.");
}

function finish(success, reason, explode = true) {
  mode = success ? "complete" : "failed";
  clearInput();
  el("pause").disabled = true;
  if (!success) {
    if (explode) {
      ship.hull = 0;
      crash = createCrash(reason);
      crashSound();
    } else {
      showFailure(reason);
    }
    comms(reason);
    syncHud();
    return;
  }
  if (mission === "waste") {
    syncHud();
    comms("Both canisters secured in the isolation zone.");
    overlay("TRANSFER COMPLETE", "Zone secured.", "Both canisters reached the isolation zone before the timer expired.", "Fly again");
    clickTone(660,.24);
    return;
  }
  if (mission!=="rescue") {
    const completion={
      night:"The stranded crew is safe at Moonbase Alpha.",
      tow:"The disabled Eagle and its crew are safe at the recovery pad.",
      signal:"The crew is safe. Alpha has logged the alien probe’s false signals.",
      escort:"The alien refugees have reached Moonbase Alpha safely."
    }[mission];
    syncHud();
    comms(completion);
    overlay("MISSION COMPLETE","All clear.",completion,"Fly again");
    clickTone(660,.24);
    return;
  }
  rescued += 4;
  if (rescued > best) {
    best = rescued;
    try { localStorage.setItem("eagle-best", best); } catch {}
  }
  syncHud();
  comms(`Crew transfer complete at ${moonbaseName}. Eagle is clear.`);
  overlay("MISSION COMPLETE", stage === sectors.length ? "All crews home." : "Crew secured.",
    `${rescued} crew rescued across this flight. ${stage < sectors.length ? `Next sector: ${sectors[stage].name}.` : "Three sectors cleared."}`,
    stage < sectors.length ? "Next sector" : "Fly again");
  clickTone(660, .24);
}

function clickTone(frequency, duration) {
  if (!sound || !audio || audio.state !== "running") return;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = "triangle";
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(.12, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + duration);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + duration);
}

function showFailure(reason) {
  overlay("FLIGHT LOST", "Eagle down.", reason, "Retry sortie");
  if (document.activeElement === canvas) el("launch").focus({preventScroll:true});
}

function createCrash(reason) {
  const fragments = Array.from({length:52}, (_, index) => {
    const angle = Math.random()*Math.PI*2;
    const speed = 22 + Math.random()*145;
    return {
      vx:Math.cos(angle)*speed+ship.vx*.22, vy:Math.sin(angle)*speed-32,
      size:2+Math.random()*(index<14 ? 9 : 3),
      life:.45+Math.random()*1.65,
      spin:(Math.random()-.5)*14,
      metal:index<14
    };
  });
  return {x:ship.x,y:ship.y,age:0,reported:false,reason,fragments};
}

function crashSound() {
  if (!sound || !audio || audio.state !== "running") return;
  const length = Math.floor(audio.sampleRate*.8);
  const buffer = audio.createBuffer(1,length,audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i=0;i<samples.length;i++) samples[i] = Math.random()*2-1;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = buffer;
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(820,audio.currentTime);
  filter.frequency.exponentialRampToValueAtTime(80,audio.currentTime+.75);
  gain.gain.setValueAtTime(.32,audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.8);
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start();
  clickTone(72,.48);
}

function damage(amount, x, y) {
  ship.hull -= amount;
  for (let i = 0; i < 13; i++) {
    effects.push({x,y,vx:Math.cos(i*2.4)*95,vy:Math.sin(i*2.4)*95,life:.35 + (i%4)*.09});
  }
  clickTone(125,.18);
  if (ship.hull <= 0) finish(false,"Hull integrity lost. Avoid debris and make a slower landing.");
}

function obstaclePosition(hazard) {
  if (hazard.kind==="mast") return {x:hazard.x,y:hazard.floor-hazard.height};
  if (hazard.kind==="meteor") {
    const phase = (clock*.19+hazard.phase*.37)%1;
    return {x:hazard.x+255-phase*510,y:42+phase*360};
  }
  const satellite = hazard.kind==="satellite";
  return {
    x:hazard.x+Math.sin(clock*(satellite ? 1.24 : .64+stage*.22)+hazard.phase)*(satellite ? 150 : 78+15*stage),
    y:hazard.y+Math.cos(clock*(satellite ? .73 : .93+stage*.13)+hazard.phase)*(satellite ? 95 : 65)
  };
}

const hazardImpact = {
  rock: {damage:34,message:"Debris strike. Check hull integrity."},
  satellite: {damage:39,message:"Satellite collision. Check hull integrity."},
  meteor: {damage:31,message:"Meteor strike. Check hull integrity."},
  mast: {damage:42,message:"Survey mast strike. Climb over the tower."}
};

function collidesWith(hazard, point, ship) {
  if (hazard.kind==="mast") {
    return (Math.abs(ship.x-point.x)<34 && ship.y+15>point.y && ship.y<hazard.floor)
      || Math.hypot((ship.x-point.x)*.65,ship.y-point.y)<27;
  }
  return Math.hypot((ship.x-point.x)*.72,ship.y-point.y)<hazard.r+15;
}

function step(dt) {
  clock += dt;
  const p = ship;
  const previousVx=p.vx;
  const thrust = active("thrust") && p.fuel > 0;
  const steering = Number(active("right")) - Number(active("left"));
  const steer = p.fuel > 0 ? steering : 0;
  const brake = active("brake") && p.fuel > 0;
  p.invulnerable = Math.max(0, p.invulnerable - dt);
  p.vx += steer * (winch.load ? 128 : 155) * dt;
  p.vx *= Math.exp(-(brake ? 4.8 : .72) * dt);
  p.vy += (49 - (thrust ? (winch.load ? 115 : 136) : 0)) * dt;
  if (brake) p.vy *= Math.exp(-1.35 * dt);
  p.vx = clamp(p.vx,-158,158);
  p.vy = clamp(p.vy,-120,155);
  p.angle += (steer * .048 - p.angle) * Math.min(1,dt*6);
  const bankTarget=p.y < ground(p.x)-21 ? steer : 0;
  p.bank += (bankTarget-p.bank)*Math.min(1,dt*6);
  const fuelUse=(thrust ? 1.85 : 0)+Math.abs(steer)*.44+(brake ? .73 : 0);
  p.fuel=Math.max(0,p.fuel-fuelUse*(mission==="waste" ? .8 : 1)*dt);
  p.x = clamp(p.x + p.vx*dt,45,length-45);
  p.y += p.vy*dt;
  if (p.y < 40) { p.y = 40; p.vy = Math.max(0,p.vy); }

  const gear = ground(p.x) - 20;
  if (boarding && (p.y < gear || Math.abs(p.x - pickup) > 62 || thrust || Math.abs(p.vx) > 18)) {
    boarding = false;
    for (const astronaut of crew) astronaut.moving = false;
    comms("Boarding interrupted. Land at the pickup pad to collect the remaining crew.");
  }
  if (p.y >= gear) {
    p.y = gear;
    const pad = Math.abs(p.x - pickup) <= 62 ? "PICKUP" : Math.abs(p.x-base) <= 65 ? "BASE" : p.x <= 300 ? "START" : "";
    if (p.vy > 31 || Math.abs(p.vx) > 44) {
      if (!pad || p.vy > 67 || Math.abs(p.vx) > 95) {
        finish(false,"Hard impact. Brake and flare before touching down.");
        return;
      }
      damage(35,p.x,p.y+18);
      if (mode !== "flight") return;
      comms("Hard landing. Keep touchdown below 3.1 m/s.");
      p.vy = -21;
    } else {
      p.vy = 0;
      if (crewMission() && (mission!=="signal" || encounter.verified) && pad === "PICKUP" && !carrying() && Math.abs(p.vx) <= 18 && !thrust) {
        boardCrew(dt);
      } else if (pad==="BASE" && (carrying() || encounter.recovered)) {
        finish(true);
        return;
      } else if (!pad && lastPad) {
        comms("Touchdown off-pad. Climb and follow the target beacon.");
      }
    }
    lastPad = pad;
    p.vx *= Math.exp(-7*dt);
    if (p.fuel <= 0 && !boarding) { finish(false,"Fuel exhausted. Use short thrust bursts and refuel at pickup.",false); return; }
  } else if (p.y < gear - 20) {
    lastPad = "air";
  }

  if (mission === "waste") {
    updateWinch(dt,(p.vx-previousVx)/dt);
    if (mode !== "flight") return;
  }

  updateEncounter(dt);
  if (mode!=="flight") return;

  if (p.invulnerable===0) {
    for (const hazard of obstacles) {
      const point=obstaclePosition(hazard);
      if (!collidesWith(hazard,point,p)) continue;
      const impact=hazardImpact[hazard.kind];
      p.invulnerable=1.5;
      p.vx*=-.55;
      p.vy=-35;
      damage(impact.damage,p.x,p.y);
      if (mode!=="flight") return;
      comms(impact.message);
      break;
    }
  }
  effects = effects.filter((spark) => spark.life > 0);
  for (const spark of effects) {
    spark.x += spark.vx * dt;
    spark.y += spark.vy * dt;
    spark.life -= dt;
  }
  hudTime += dt;
  if (hudTime >= .12) { syncHud(); hudTime = 0; }
}

function updateEncounter(dt) {
  if (mission==="night" && clock>=encounter.nextPing) {
    encounter.nextPing=clock+beaconPeriod;
    encounter.pulseUntil=clock+1.4;
    const {x}=destination();
    const range=Math.round(Math.abs(x-ship.x)/10)*10;
    const name=carrying() ? "Alpha beacon" : "Crew beacon";
    comms(`${name}: ${range} m ${x>=ship.x ? "right" : "left"}.`);
    clickTone(carrying() ? 420 : 680,.16);
  }

  if ((mission!=="tow" && mission!=="escort") || encounter.recovered) return;
  const target=encounter.target;
  const dx=ship.x-target.x, dy=ship.y-target.y;
  if (mission==="escort") {
    const inBand=dx>80 && dx<245 && Math.abs(dy)<95;
    if (inBand!==encounter.following) {
      encounter.following=inBand;
      comms(inBand ? "Alien shuttle: We see you. Keep that distance." : "Alien shuttle: Holding. Move ahead and stay in escort range.");
    }
    target.vx+=((inBand ? 92 : 0)-target.vx)*Math.min(1,dt*2.1);
    target.x=Math.min(base,target.x+target.vx*dt);
    target.y=185+Math.sin(clock*1.2)*10;
    if (target.x>=base-1) {
      encounter.recovered=true;
      target.vx=0;
      target.y=ground(base)-23;
      comms("Alien shuttle secure. Land at Moonbase Alpha.");
      syncHud();
      return;
    }
  } else if (!encounter.attached) {
    target.x=pickup+Math.sin(clock*.23)*125;
    target.y=260+Math.sin(clock*.47)*24;
    target.vx=Math.cos(clock*.23)*28.75;
    target.vy=Math.cos(clock*.47)*11.28;
  } else {
    const anchorX=ship.x-towRestLength;
    const anchorY=ship.y+43;
    target.vx+=(2.8*(anchorX-target.x)+2.7*(ship.vx-target.vx))*dt;
    target.vy+=(3*(anchorY-target.y)+3.2*(ship.vy-target.vy))*dt;
    target.x+=target.vx*dt;
    target.y+=target.vy*dt;
    const cableLength=Math.hypot(target.x-ship.x,target.y-ship.y);
    if (cableLength>252) {
      encounter.attached=false;
      comms("Tow line broke. Match speed and reconnect.");
      return;
    }
    const terrainClearance=ground(target.x)-target.y;
    if (Math.abs(target.x-base)<85 && terrainClearance>=32 && terrainClearance<recoveryClearance &&
        Math.abs(target.vx)<39 && Math.abs(target.vy)<36) {
      encounter.recovered=true;
      encounter.attached=false;
      Object.assign(target,{x:base-75,y:ground(base-75)-20,vx:0,vy:0});
      comms("Recovery team has the disabled Eagle. Land at Alpha.");
      syncHud();
      return;
    }
    if (terrainClearance<15) {
      finish(false,"The disabled Eagle hit the terrain. Keep the tow higher until the recovery pad.");
      return;
    }
  }

  if (Math.abs(ship.x-target.x)<69 && Math.abs(ship.y-target.y)<31) {
    finish(false,mission==="tow" ? "The Eagles collided. Leave more room when you match speed." : "The Eagle collided with the alien shuttle. Keep a safe lead.");
  }
}

function missionAction() {
  if (mode!=="flight") return;
  if (mission==="tow" && !encounter.attached && !encounter.recovered) {
    const target=encounter.target;
    const dx=ship.x-target.x,dy=ship.y-target.y;
    if (dx<82 || dx>205 || dy>8 || dy<-104 ||
        Math.hypot(ship.vx-target.vx,ship.vy-target.vy)>44) {
      comms("Match speed, then move just above and to the right of the disabled Eagle.");
      return;
    }
    encounter.attached=true;
    comms("Tow attached. Fly to Alpha, then slow down and descend over the recovery zone.");
    clickTone(560,.17);
  }
  if (mission==="signal" && !encounter.verified) {
    const nearby=signalPositions().filter(x=>!encounter.scanned.has(x))
      .sort((a,b)=>Math.abs(a-ship.x)-Math.abs(b-ship.x))[0];
    if (Math.abs(nearby-ship.x)>190) { comms("No readable signal. Fly within 190 m of a beacon."); return; }
    encounter.scanned.add(nearby);
    encounter.verified=nearby===pickup;
    comms(encounter.verified ? "Human distress code confirmed. Land here to collect the crew."
      : "Alien echo confirmed. Disregard this beacon and scan the next one.");
    clickTone(encounter.verified ? 620 : 280,.17);
  }
  syncHud();
}

function hookPosition() {
  return {
    x:ship.x+Math.sin(winch.angle)*winch.length,
    y:ship.y+13+Math.cos(winch.angle)*winch.length
  };
}

function updateWinch(dt,horizontalAcceleration) {
  if (clock>=wasteTimeLimit) {
    const center=winch.load ? hookPosition() : canisters.find(crate=>!crate.delivered);
    finish(false,"Transfer window expired. The remaining canister detonated.");
    if (center && crash) Object.assign(crash,{x:center.x,y:center.y,focus:true});
    return;
  }

  winch.holdoff=Math.max(0,winch.holdoff-dt);
  const control=Number(active("lower"))-Number(active("raise"));
  const previousLength=winch.length;
  const nextLength=clamp(previousLength+control*37*dt,winchMin,winchMax);
  const damping=winch.load ? 1.25 : 2.4;
  // Ship acceleration drives the pendulum and changing rope length shifts its swing.
  const reelRate=(nextLength-previousLength)/dt;
  const angularAcceleration=-(49*Math.sin(winch.angle)+clamp(horizontalAcceleration,-240,240)*Math.cos(winch.angle))/nextLength
    -(damping+2*reelRate/Math.max(40,nextLength))*winch.swing;
  winch.swing=clamp(winch.swing+angularAcceleration*dt,-2.4,2.4);
  winch.angle=clamp(winch.angle+winch.swing*dt,-1.08,1.08);
  winch.length=nextLength;

  const hook=hookPosition();
  const floor=ground(hook.x);
  if (winch.load) {
    const previousY=winch.previousY ?? hook.y;
    winch.previousY=hook.y;
    winch.load.x=hook.x;
    winch.load.y=Math.min(hook.y+10,floor-12);
    const downSpeed=(hook.y-previousY)/dt;
    if (hook.y+23>floor && (Math.abs(ship.vx)>52 || downSpeed>73) && winch.holdoff===0) {
      winch.holdoff=1.2;
      winch.swing*=-.4;
      winch.length=Math.max(winchMin,winch.length-17);
      winch.previousY=null;
      damage(20,hook.x,floor-12);
      if (mode==="flight") comms("Canister struck the surface. Reel the load in before moving.");
    }
  } else if (winch.holdoff===0 && winch.length>=20 && Math.abs(ship.vx)<24 && Math.abs(ship.vy)<29) {
    const crate=canisters.find(item=>!item.delivered && Math.abs(item.x-hook.x)<13 && Math.abs(item.y-10-hook.y)<15);
    if (crate) {
      winch.load=crate;
      winch.previousY=null;
      winch.holdoff=.75;
      comms("Canister latched. Reel in before flying to the isolation zone.");
      clickTone(580,.15);
      syncHud();
    }
  }
}

function releaseLoad() {
  if (mission!=="waste" || mode!=="flight") return;
  if (!winch.load) { comms("Hook empty. Lower it onto the top of a canister."); return; }
  const hook=hookPosition();
  if (Math.abs(hook.x-base)>74) { comms("Carry the canister to the isolation pad before releasing."); return; }
  if (Math.abs(hook.y+22-ground(hook.x))>15 || Math.abs(ship.vx)>23 || Math.abs(ship.vy)>25 || Math.abs(winch.swing)>.37) {
    comms("Steady the Eagle and lower the canister gently onto the pad first.");
    return;
  }
  const slot=base+(winch.delivered===0 ? -34 : 34);
  Object.assign(winch.load,{x:slot,y:ground(slot)-12,delivered:true});
  winch.load=null;
  winch.holdoff=1;
  winch.delivered++;
  if (winch.delivered===canisters.length) finish(true);
  else {
    comms("First canister secured. Return for the second.");
    clickTone(660,.16);
    syncHud();
  }
}

function boardCrew(dt) {
  if (!boarding) {
    boarding = true;
    comms("Survey team approaching. Hold on the pad until all four are aboard.");
  }
  for (const astronaut of crew) {
    if (astronaut.boarded) continue;
    const distance = ship.x - astronaut.x;
    if (Math.abs(distance) <= 5) {
      astronaut.boarded = true;
      astronaut.moving = false;
      aboard++;
      clickTone(360 + aboard*60,.07);
    } else {
      astronaut.facing = Math.sign(distance);
      astronaut.x += astronaut.facing * Math.min(Math.abs(distance),astronaut.pace*dt);
      astronaut.phase += dt*19;
      astronaut.moving = true;
    }
  }
  if (carrying()) {
    boarding = false;
    ship.fuel = 100;
    comms(`Four crew aboard. Fuel tanks full. Proceed to ${moonbaseName}.`);
    syncHud();
  }
}

function syncHud() {
  const target = destination().x;
  el("sector").dataset.urgent = "false";
  el("sector").textContent = `SECTOR ${String(stage).padStart(2,"0")} · ${sector.name.toUpperCase()}`;
  if (mission === "waste") {
    const time=Math.max(0,Math.ceil(wasteTimeLimit-clock));
    el("sector").dataset.urgent = String(time<=20);
    el("sector").textContent=`WASTE TRANSFER · ${Math.floor(time/60)}:${String(time%60).padStart(2,"0")}`;
    el("objective").textContent=winch.load ? "Carry to the isolation zone" : winch.delivered===2 ? "Transfer complete" : "Hook a canister";
    el("guidance").textContent=`${winch.delivered} of 2 secured · ${Math.round(Math.abs(ship.x-target))} m to ${winch.load ? "drop" : "pickup"}`;
  } else if (mission==="tow" || mission==="escort") {
    const other=encounter.target;
    const gap=Math.round(Math.hypot(other.x-ship.x,other.y-ship.y));
    el("objective").textContent=encounter.recovered ? "Land at Moonbase Alpha"
      : mission==="tow" ? encounter.attached ? "Tow to Alpha’s recovery pad" : "Match the disabled Eagle"
      : "Guide the alien shuttle";
    el("guidance").textContent=encounter.recovered ? "Clear to land"
      : mission==="tow" ? encounter.attached ? `${Math.round(Math.abs(base-other.x))} m to recovery zone`
        : `${gap} m separation · ${(Math.hypot(ship.vx-other.vx,ship.vy-other.vy)/10).toFixed(1)} m/s relative`
      : `${Math.round(ship.x-other.x)} m lead · aim for 80–245 m`;
  } else if (mission==="signal" && !encounter.verified) {
    el("objective").textContent="Verify the distress signal";
    el("guidance").textContent=`${encounter.scanned.size} false signals cleared · scan within 190 m`;
  } else if (mission==="night" && !boarding) {
    el("objective").textContent=carrying() ? "Return to Moonbase Alpha" : "Follow the crew’s radio pings";
    el("guidance").textContent=`ALT ${Math.max(0,Math.round(ground(ship.x)-ship.y-20))} m · ${clock<encounter.pulseUntil ? "BEACON RECEIVED" : "LISTENING"}`;
  } else {
    el("objective").textContent = carrying() ? `Return the crew to ${moonbaseName}` : boarding ? "Hold for boarding" : "Reach the survey team";
    el("guidance").textContent = boarding ? `${aboard} of ${crew.length} astronauts aboard` : `${Math.round(Math.abs(ship.x-target))} m to ${carrying() ? moonbaseName : "pickup"} · land below 3.1 m/s`;
  }
  const fuel = Math.ceil(ship.fuel), hull = Math.max(0,ship.hull);
  el("compact-telemetry").textContent = `FUEL ${fuel}% · HULL ${hull}% · ${(Math.abs(ship.vy)/10).toFixed(1)} m/s${ship.vy < -1 ? " ↑" : ship.vy > 1 ? " ↓" : ""}`;
  const guidance=el("guidance").textContent;
  el("compact-objective").textContent=mission==="waste"
    ? `${guidance} · Hook ${Math.round(winch.length)} m${winch.load ? " (loaded)" : ""}`
    : guidance;
  el("mission-action").disabled=mission==="tow" ? encounter.attached || encounter.recovered : encounter.verified;
  el("fuel").textContent = `${fuel}%`;
  el("hull").textContent = `${hull}%`;
  el("fuel-gauge").value = fuel;
  el("hull-gauge").value = hull;
  el("altitude").textContent = `${Math.max(0,Math.round(ground(ship.x)-ship.y-20))} m`;
  el("speed").textContent = `${(Math.abs(ship.vy)/10).toFixed(1)} m/s ${ship.vy < -1 ? "↑" : ship.vy > 1 ? "↓" : ""}`;
  el("position").style.left = `${clamp((ship.x-departure)/(base-departure)*100,0,100)}%`;
  el("score").textContent = mission === "waste"
    ? `Hook: ${Math.round(winch.length)} m · ${winch.load ? "LOAD ATTACHED" : "EMPTY"}`
    : `Best: ${best} crew rescued`;
}

function resize() {
  viewWidth = canvas.clientWidth;
  viewHeight = canvas.clientHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(viewWidth*dpr);
  canvas.height = Math.round(viewHeight*dpr);
}

function polygon(points, fill, stroke) {
  ctx.beginPath();
  points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  ctx.closePath();
  if (fill) { ctx.fillStyle=fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle=stroke; ctx.stroke(); }
}

function rect(x,y,w,h,color) {
  ctx.fillStyle=color;
  ctx.fillRect(x,y,w,h);
}

function transporter(x,y,size,angle,flame,cargo,briefing=false,forward=false,bank=0) {
  const useBank = !briefing && eagleBank.naturalWidth && !reduceMotion?.matches;
  const sprite = briefing && eagleHero.naturalWidth ? eagleHero : eagleSide;
  if (!sprite.naturalWidth) return;

  const width = briefing ? 132 : 127;
  const height = width * (useBank ? eagleBank.naturalHeight / 7 / eagleBank.naturalWidth : sprite.naturalHeight / sprite.naturalWidth);
  const left = -width/2;
  // Keep the bottom of the landing feet aligned with the physics contact point.
  const top = (briefing ? height/2 : 20/.72) - height*(useBank ? .8 : 1);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.scale(size,size);
  if (flame) {
    const anchors = briefing && sprite === eagleHero
      ? [[.21,.63],[.69,.82]]
      : [[.23,useBank ? .63 : .75],[.77,useBank ? .63 : .75]];
    const plume = 16 + Math.sin(lastTime*.055)*4;
    for (const [u,v] of anchors) {
      const nozzleX = left + width*u;
      const nozzleY = top + height*v;
      polygon([[nozzleX-5,nozzleY],[nozzleX+5,nozzleY],[nozzleX,nozzleY+plume]],"#f5873c");
      polygon([[nozzleX-2,nozzleY],[nozzleX+2,nozzleY],[nozzleX,nozzleY+plume*.58]],"#fff1ad");
    }
  }
  if (forward) {
    const flicker=reduceMotion?.matches ? 0 : Math.sin(lastTime*.065)*9;
    for (const heightFraction of (useBank ? [.18,.35,.51] : [.21,.43,.63])) {
      const nozzleY=top+height*heightFraction;
      const reach=32+flicker+heightFraction*10;
      polygon([[left+4,nozzleY-4],[left+4,nozzleY+4],[left-reach,nozzleY]],"#eb6238");
      polygon([[left+3,nozzleY-2.5],[left+3,nozzleY+2.5],[left-reach*.62,nozzleY]],"#ffb645");
      polygon([[left+2,nozzleY-1.25],[left+2,nozzleY+1.25],[left-reach*.37,nozzleY]],"#fff3ce");
    }
  }
  if (useBank) {
    const frame=Math.round((clamp(bank,-1,1)+1)*3);
    const frameHeight=eagleBank.naturalHeight/7;
    ctx.drawImage(eagleBank,0,frame*frameHeight,eagleBank.naturalWidth,frameHeight,left,top,width,height);
  } else {
    ctx.drawImage(sprite,left,top,width,height);
  }
  if (cargo) {
    ctx.fillStyle = "#ffd084";
    ctx.beginPath();
    ctx.arc(0,top+height*.65,1.8,0,Math.PI*2);
    ctx.fill();
  }
  ctx.restore();
}

function landscape(scale) {
  const width = viewWidth/scale, height = viewHeight/scale;
  const sky = ctx.createLinearGradient(0,0,0,height);
  sky.addColorStop(0,"#101721"); sky.addColorStop(.64,"#1c2930"); sky.addColorStop(1,"#57554b");
  rect(0,0,width,height,sky);
  for (const star of stars) {
    const x = ((star.x*width-camera*.045)%width + width)%width;
    rect(x,star.y*height*.83,star.r,star.r,star.r>.95 ? "#dedcc1" : "#7a8b90");
  }
  const px=width*.77, py=height*.24, radius=Math.min(width,height)*.20;
  const planet = ctx.createRadialGradient(px-radius*.35,py-radius*.45,0,px,py,radius);
  planet.addColorStop(0,"#b4c2b3"); planet.addColorStop(.52,"#647f7d"); planet.addColorStop(1,"#344851");
  ctx.save();
  ctx.beginPath(); ctx.arc(px,py,radius,0,Math.PI*2); ctx.clip();
  rect(px-radius,py-radius,radius*2,radius*2,planet);
  for(let i=0;i<8;i++){
    ctx.fillStyle=i%2 ? "#b5c9aa30" : "#2c5a623e";
    ctx.beginPath(); ctx.ellipse(px+(i%3-1)*radius*.34,py+(i-3.4)*radius*.23,radius*.85,radius*.1,-.28,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
  for(let layer=0;layer<2;layer++){
    const points=[[-12,570]];
    for(let x=-12;x<width+32;x+=20){
      const t=x+camera*(.2+layer*.13);
      const y=385+layer*34+22*Math.sin(t*.011+layer)+13*Math.sin(t*.034)+7*Math.cos(t*.082);
      points.push([x,y]);
    }
    points.push([width+32,570]);
    polygon(points,layer===0 ? "#343f43" : "#454f4d");
  }
}

function pad(x, label, lit) {
  const y=ground(x);
  rect(x-66,y-6,132,6,"#242b2b");
  rect(x-66,y-6,132,2,lit ? "#ffba55" : "#779687");
  for (let i=-60;i<65;i+=15) rect(x+i,y-4,5,4,"#bd995b");
  ctx.textAlign="center";
  ctx.font=`600 12px ${panelFace}`;
  ctx.fillStyle=lit ? "#ffd084" : "#adc8b9";
  ctx.fillText(label,x,y+17);
  if (lit) {
    const pulse=.45+.4*Math.sin(clock*4);
    ctx.strokeStyle=`rgba(255,186,85,${pulse})`;
    ctx.setLineDash([5,8]);
    ctx.beginPath(); ctx.moveTo(x,y-26); ctx.lineTo(x,y-115); ctx.stroke();
    ctx.setLineDash([]);
    polygon([[x-8,y-110],[x+8,y-110],[x,y-98]],"#ffbd62");
  }
}

function drawAstronaut(astronaut) {
  if (astronaut.boarded) return;
  const stride = astronaut.moving ? Math.sin(astronaut.phase) : 0;
  ctx.save();
  ctx.translate(astronaut.x,ground(astronaut.x)-1);
  ctx.scale(astronaut.facing,1);
  ctx.lineWidth=2.3;
  ctx.lineCap="round";
  ctx.strokeStyle="#ff8a39";
  for (const direction of [-1,1]) {
    ctx.beginPath();
    ctx.moveTo(direction,-6);
    ctx.lineTo(direction*stride*3.8,-2.5);
    ctx.lineTo(direction*(stride*4.8+1),-Math.max(0,direction*stride*2.4));
    ctx.moveTo(1,-11);
    ctx.lineTo(direction*stride*3.5+1,-7.5);
    ctx.stroke();
  }
  rect(-4.5,-13,2.5,6,"#a84925");
  rect(-2.7,-13,5.8,7,"#ff7834");
  rect(-2.7,-8,5.8,1.4,"#fbd09a");
  ctx.fillStyle="#ffcb8e";
  ctx.beginPath(); ctx.arc(.6,-15.4,3.1,0,Math.PI*2); ctx.fill();
  rect(.45,-16.6,3.3,2.4,"#263038");
  ctx.restore();
}

function drawCrash({x,y,age,fragments}) {
  ctx.save();
  if (reduceMotion?.matches) {
    if (age < 1) {
      ctx.globalAlpha = .62*(1-age);
      ctx.fillStyle = "#ff8140";
      ctx.beginPath(); ctx.arc(x,y,38,0,Math.PI*2); ctx.fill();
    }
    ctx.restore();
    return;
  }

  for (let i=0;i<12;i++) {
    const t=age-i*.045;
    if (t<=0 || t>=2.8) continue;
    const spread=Math.sin(i*2.4);
    const px=x+spread*(10+t*29), py=y-8-i%3*8-t*(19+i%5*6);
    const radius=9+t*(12+i%4*2);
    const smoke=ctx.createRadialGradient(px,py,0,px,py,radius);
    smoke.addColorStop(0,`rgba(118,111,103,${.51*(1-t/2.8)})`);
    smoke.addColorStop(1,"rgba(68,65,65,0)");
    ctx.fillStyle=smoke;
    ctx.fillRect(px-radius,py-radius,radius*2,radius*2);
  }

  if (age < .86) {
    const radius=23+103*Math.sqrt(age/.86);
    const glow=ctx.createRadialGradient(x,y,0,x,y,radius);
    const intensity=1-age/.86;
    glow.addColorStop(0,`rgba(255,246,204,${intensity})`);
    glow.addColorStop(.24,`rgba(255,197,81,${intensity})`);
    glow.addColorStop(.58,`rgba(251,79,26,${.86*intensity})`);
    glow.addColorStop(1,"rgba(255,37,8,0)");
    ctx.fillStyle=glow;
    ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
  }
  if (age < .95) {
    ctx.strokeStyle=`rgba(255,199,105,${.72*(1-age/.95)})`;
    ctx.lineWidth=2.3*(1-age/.95)+.5;
    ctx.beginPath(); ctx.arc(x,y,12+age*165,0,Math.PI*2); ctx.stroke();
  }

  for (const fragment of fragments) {
    if (age >= fragment.life) continue;
    const px=x+fragment.vx*age;
    const py=Math.min(ground(px)-2,y+fragment.vy*age+43*age*age);
    ctx.globalAlpha=1-age/fragment.life;
    if (fragment.metal) {
      ctx.save();
      ctx.translate(px,py); ctx.rotate(age*fragment.spin);
      rect(-fragment.size/2,-2,fragment.size,4,age<.3 ? "#ffe2a0" : "#91847a");
      ctx.restore();
    } else {
      ctx.strokeStyle=age<.45 ? "#ffe195" : "#f87536";
      ctx.lineWidth=fragment.size*.58;
      ctx.beginPath(); ctx.moveTo(px,py);
      ctx.lineTo(px-fragment.vx*.07,py-(fragment.vy+86*age)*.07);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawCanister(crate) {
  const {x,y}=crate;
  rect(x-10,y-13,20,25,crate.delivered ? "#769680" : "#c29643");
  rect(x-8,y-10,4,19,"#e0bd69");
  rect(x-11,y-13,22,3,"#34373a");
  rect(x-11,y+9,22,3,"#34373a");
  polygon([[x,y-7],[x+6,y+4],[x-6,y+4]],"#2a2921");
  rect(x-.7,y-4,1.4,5,"#f7c44c");
}

function drawWinch() {
  const hook=hookPosition();
  const endY=Math.min(hook.y,ground(hook.x)-(winch.load ? 22 : 4));
  ctx.strokeStyle="#d2d5cb";
  ctx.lineWidth=1.6;
  ctx.beginPath(); ctx.moveTo(ship.x,ship.y+13); ctx.lineTo(hook.x,endY); ctx.stroke();
  ctx.strokeStyle="#e3b665";
  ctx.lineWidth=2.5;
  ctx.beginPath(); ctx.arc(hook.x,endY,3.2,0,Math.PI*1.5); ctx.stroke();
}

function drawHazard(hazard,x,y) {
  if (hazard.kind==="mast") {
    polygon([[x-18,hazard.floor],[x-4,y+10],[x+4,y+10],[x+18,hazard.floor]],"#202c31","#779197");
    for (let height=y+26; height<hazard.floor-12; height+=16) {
      const a=5+(height-y)*.08;
      polygon([[x-a,height],[x+a,height+13],[x+a,height],[x-a,height+13]],null,"#546e76");
    }
    polygon([[x-19,y+8],[x+16,y-10],[x+13,y+5],[x+2,y+13],[x-10,y+14]],"#aab6b1","#33494c");
    rect(x-2,y-6,4,4,Math.sin(clock*5)>.1 ? "#ff7c57" : "#925642");
    return;
  }
  if (hazard.kind==="satellite") {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(clock*.87+hazard.phase);
    rect(-31,-5,62,10,"#6c8d98");
    for (const offset of [-33,14]) {
      rect(offset,-9,19,18,"#48688a");
      for (let i=2; i<18; i+=5) rect(offset+i,-8,1,16,"#8ea9bf");
    }
    polygon([[-12,-9],[10,-9],[13,-5],[13,7],[-9,10],[-13,5]],"#d0c7a6","#303d43");
    rect(-4,-4,7,7,"#657e84");
    rect(1,-15,2,7,"#c7cfc2");
    rect(8,2,4,3,"#ff9c54");
    ctx.restore();
    return;
  }
  if (hazard.kind==="meteor") {
    polygon([[x-2,y-9],[x+67,y-48],[x+11,y+4]],"#a8422b");
    polygon([[x-8,y-6],[x+45,y-28],[x+12,y+6]],"#f5783c");
    polygon([[x-11,y-2],[x+17,y-12],[x+9,y+7],[x-3,y+9]],"#ffd389");
    return;
  }
  const shape=Array.from({length:8},(_,i)=>{
    const angle=i*Math.PI/4+clock*.24+hazard.phase;
    const r=hazard.r*(.83+(i*17%7)*.044);
    return [x+Math.cos(angle)*r,y+Math.sin(angle)*r];
  });
  polygon(shape,"#545958","#8b9184");
  polygon([shape[0],shape[1],shape[2],[x-5,y-4]],"#333e3f");
}

function drawEncounter() {
  if (mode==="ready") return;
  if (mission==="signal" && !encounter.verified) {
    for(const x of signalPositions()) {
      if (encounter.scanned.has(x)) continue;
      const y=ground(x)-35;
      polygon([[x,y-23],[x+13,y],[x,y+13],[x-13,y]],"#654d81","#bea7e5");
      ctx.strokeStyle="#c49cdc";
      ctx.beginPath();
      ctx.arc(x,y-6,20+7*Math.sin(clock*3),0,Math.PI*2);
      ctx.stroke();
    }
    return;
  }
  const target=encounter.target;
  if (mission==="tow") {
    if (encounter.attached) {
      ctx.strokeStyle="#d1c8a7";
      ctx.lineWidth=2;
      ctx.beginPath();
      ctx.moveTo(ship.x-37,ship.y+8);
      ctx.quadraticCurveTo((ship.x+target.x)/2,(ship.y+target.y)/2+18,target.x+32,target.y);
      ctx.stroke();
    }
    transporter(target.x,target.y,.72,.02,false,false);
    rect(target.x-2,target.y-8,5,3,"#ef735d");
  } else if (mission==="escort") {
    const {x,y}=target;
    polygon([[x-44,y],[x-18,y-17],[x+29,y-13],[x+47,y],[x+22,y+10],[x-26,y+10]],"#435f73","#b3ddd8");
    polygon([[x-13,y-17],[x-4,y-26],[x+15,y-25],[x+25,y-13]],"#6b8797","#c7e0d9");
    rect(x-18,y-1,42,3,"#9ff0d5");
    for(let i=-19;i<=19;i+=19) rect(x+i,y+9,7,3,"#f8c782");
    if (!encounter.recovered) {
      ctx.strokeStyle=encounter.following ? "#97d7b8a0" : "#e0b67580";
      ctx.setLineDash([5,6]);
      ctx.strokeRect(x+80,y-95,165,190);
      ctx.setLineDash([]);
    }
  }
}

function drawDarkness(width) {
  const x=ship.x-camera, y=ship.y;
  const heading=ship.vx<-12 ? -1 : 1;
  const beamX=x+heading*105,beamY=y+43;
  const shadow=ctx.createRadialGradient(beamX,beamY,20,beamX,beamY,250);
  shadow.addColorStop(0,"#03081700");
  shadow.addColorStop(.38,"#03081708");
  shadow.addColorStop(.69,"#030817c2");
  shadow.addColorStop(1,"#030817fa");
  rect(0,0,width,570,shadow);
  if (clock<encounter.pulseUntil && !crash) {
    const age=1.4-(encounter.pulseUntil-clock);
    const px=destination().x-camera;
    if(px>=0 && px<=width) {
      ctx.strokeStyle=`rgba(147,224,215,${Math.max(0,1-age/1.4)})`;
      ctx.lineWidth=2;
      ctx.beginPath();
      ctx.arc(px,ground(destination().x)-25,12+age*78,0,Math.PI*2);
      ctx.stroke();
    }
  }
}

function draw() {
  if (!viewWidth || !viewHeight) return;
  const scale=viewHeight/570;
  const width=viewWidth/scale;
  const focusX=crash?.focus ? crash.x : ship.x;
  camera=mode === "ready" ? 0 : clamp(focusX-width*.42,0,Math.max(0,length-width));
  ctx.setTransform(dpr*scale,0,0,dpr*scale,0,0);
  landscape(scale);
  ctx.save();
  ctx.translate(-camera,0);
  polygon([...terrain,[length,570],[0,570]],"#585c53");
  ctx.strokeStyle="#888b75"; ctx.beginPath();
  terrain.forEach(([x,y],i)=> i ? ctx.lineTo(x,y) : ctx.moveTo(x,y)); ctx.stroke();
  for (let i=0;i<Math.ceil(length/23);i++){
    const x=(i*139+i*i*37)%length, y=ground(x)+9+(i%8)*6;
    rect(x,y,5+i%11,1+(i%3),"#3d4640");
  }
  pad(departure,"DEPARTURE",false);
  if (mission==="waste" || (crewMission() && (mission!=="signal" || encounter.verified))) {
    pad(pickup,mission==="waste" ? "WASTE PICKUP" : "SURVEY PICKUP",mission==="waste" ? !winch.load : !carrying());
  }
  pad(base,mission==="waste" ? "ISOLATION ZONE" : moonbaseName,mission==="waste" ? !!winch.load : carrying());
  if (mission==="waste" && mode!=="ready") {
    for (const crate of canisters) drawCanister(crate);
    if (mode!=="failed" && winch.length>winchMin+1) drawWinch();
  }
  for (const hazard of obstacles) {
    const {x,y}=obstaclePosition(hazard);
    if (x>=camera-90 && x<=camera+width+90) drawHazard(hazard,x,y);
  }
  drawEncounter();
  if (crewMission() && (mission!=="signal" || encounter.verified) && mode !== "ready") {
    for (const astronaut of crew) drawAstronaut(astronaut);
  }
  if (mode !== "ready" && mode !== "failed") {
    if (ship.invulnerable===0 || Math.floor(clock*12)%2===0) {
      const powered=mode==="flight" && ship.fuel>0;
      transporter(ship.x,ship.y,.72,ship.angle,powered&&active("thrust"),carrying(),false,
        powered&&active("right")&&!active("left"),ship.bank);
    }
  }
  for(const spark of effects) rect(spark.x,spark.y,3,2,"#ffb752");
  if (crash) drawCrash(crash);
  ctx.restore();

  if (mission==="night" && mode!=="ready" && !crash) drawDarkness(width);
  if (mode === "ready") {
    transporter(width*.74,369+Math.sin(lastTime*.002)*5,Math.min(3.0,width/240),-.16,true,false,true);
  } else if (mode === "flight" && (mission!=="night" || clock<encounter.pulseUntil)) {
    const marker=destination();
    const target=marker.x-camera;
    if(target>width-102 || target<102){
      const x=clamp(target,88,width-88);
      rect(x-83,17,166,24,"#101618");
      ctx.fillStyle="#ffc370";ctx.textAlign="center";ctx.font=`600 12px ${panelFace}`;
      ctx.fillText(`${target<x ? "◀" : "▶"} ${marker.label}`,x,33);
    }
  }
}

function frame(time) {
  const dt=Math.min((time-lastTime)/1000,.05);
  lastTime=time;
  if (mode === "flight") {
    elapsed+=dt;
    while (elapsed>=1/120 && mode==="flight") { step(1/120); elapsed-=1/120; }
  }
  if (crash) {
    crash.age = Math.min(3.2,crash.age + dt);
    if (!crash.reported && crash.age >= (reduceMotion?.matches ? .65 : 1.55)) {
      crash.reported = true;
      showFailure(crash.reason);
    }
  }
  draw();
  requestAnimationFrame(frame);
}

window.addEventListener("keydown",(event)=>{
  if (event.code==="KeyF" && (mission==="tow" || mission==="signal") && mode==="flight" &&
      !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    missionAction();
    return;
  }
  if (event.code==="KeyX" && mission==="waste" && mode==="flight" && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    releaseLoad();
    return;
  }
  if (event.code==="Escape" || event.code==="KeyP") {
    if (!event.repeat && (mode==="flight" || mode==="paused")) { event.preventDefault(); togglePause(); }
    return;
  }
  const control=keys[event.code];
  if (!control || mode!=="flight" || event.altKey || event.ctrlKey || event.metaKey ||
      (event.code==="Space" && event.target instanceof HTMLButtonElement)) return;
  event.preventDefault();
  heldKeys.set(event.code,control);
  showInputs();
});
window.addEventListener("keyup",(event)=>{ heldKeys.delete(event.code); showInputs(); });
window.addEventListener("blur",clearInput);
document.addEventListener("visibilitychange",()=>{ if(document.hidden && mode==="flight") togglePause(); });
function releasePointer(event) {
  if (pointers.delete(event.pointerId)) showInputs();
}

window.addEventListener("pointerup",releasePointer);
window.addEventListener("pointercancel",releasePointer);
controls.forEach((button)=>{
  button.addEventListener("pointerdown",(event)=>{
    if (mode!=="flight" || (event.pointerType==="mouse" && event.button!==0)) return;
    event.preventDefault();
    pointers.set(event.pointerId,button.dataset.control);
    // Each contact stays bound to its own button even when a thumb slides off it.
    try { button.setPointerCapture?.(event.pointerId); } catch {}
    showInputs();
  });
  button.addEventListener("lostpointercapture",releasePointer);
  button.addEventListener("contextmenu",(event)=>event.preventDefault());
});
el("launch").addEventListener("click",()=>{
  begin();
  canvas.tabIndex=-1;
  canvas.focus({preventScroll:true});
});
el("pause").addEventListener("click",togglePause);
el("mission-select").addEventListener("change",(event)=>selectMission(event.target.value));
el("mission-action").addEventListener("click",missionAction);
el("release-load").addEventListener("click",releaseLoad);
el("sound").addEventListener("click",async ()=>{
  const Audio=window.AudioContext || window.webkitAudioContext;
  if(!Audio) return;
  try {
    if(!sound){
      audio ||= new Audio();
      await audio.resume();
    }
    sound=!sound;
    el("sound").textContent=sound?"Sound on":"Sound off";
    el("sound").setAttribute("aria-pressed",String(sound));
    clickTone(520,.11);
  } catch {
    el("sound").disabled=true;
    el("sound").textContent="Sound unavailable";
  }
});
new ResizeObserver(resize).observe(canvas);
prepare();
resize();
requestAnimationFrame(frame);
