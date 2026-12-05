const $ = (id) => document.getElementById(id);
const state = { sport:"soccer", home:"Home Team", away:"Away Team", scores:{home:0,away:0}, period:1, periodLength:25, periodCount:2, remaining:1500, running:false, roster:[], events:[], history:[], finished:false };
let tick = null;
const storeKey = "gameday-scoreboard-preview-v1";
function save(){ localStorage.setItem(storeKey, JSON.stringify(state)); }
function toast(msg){ const el=$("toast"); el.textContent=msg; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2200); }
function ordinal(n){return n===1?"1st":n===2?"2nd":n===3?"3rd":n+"th";}
function periodName(){ if(state.sport==="soccer") return state.periodCount===2?(state.period===1?"1st Half":"2nd Half"):ordinal(state.period)+" Period"; return ordinal(state.period)+" Quarter"; }
function render(){
  $("homeDisplay").textContent=state.home; $("awayDisplay").textContent=state.away;
  $("homeScore").textContent=state.scores.home; $("awayScore").textContent=state.scores.away;
  $("periodDisplay").textContent=periodName(); $("periodCountDisplay").textContent="Period "+state.period+" of "+state.periodCount;
  $("clock").textContent=String(Math.floor(state.remaining/60)).padStart(2,"0")+":"+String(state.remaining%60).padStart(2,"0");
  $("clockState").textContent=state.running?"Clock is running":state.remaining===0?"Period time complete":"Clock is paused";
  $("clockToggle").textContent=state.running?"Ⅱ Pause clock":"▶ Start clock";
  $("rosterList").innerHTML=state.roster.length?state.roster.map((p,i)=>'<div class="roster-item"><span><b>#'+escapeHtml(p.number||"—")+'</b> '+escapeHtml(p.name)+' <span class="player-meta">· '+(p.team==="home"?escapeHtml(state.home):escapeHtml(state.away))+'</span></span><button class="text-button" data-remove="'+i+'">Remove</button></div>').join(""):'<p class="empty">Add players to track who scores.</p>';
  $("timeline").innerHTML=state.events.length?[...state.events].reverse().map((e)=>'<div class="timeline-item"><div><strong>'+escapeHtml(e.team==="home"?state.home:state.away)+' · '+escapeHtml(e.player||"Unassigned scorer")+'</strong><div class="event-meta">'+escapeHtml(e.period)+' · '+e.time+'</div></div><b>+'+e.points+'</b></div>').join(""):'<p class="empty">Scores will appear here as the game unfolds.</p>';
  $("historyList").innerHTML=state.history.length?[...state.history].reverse().map(h=>'<div class="history-item"><div><b>'+escapeHtml(h.home)+' vs '+escapeHtml(h.away)+'</b><div class="history-date">'+escapeHtml(h.date)+' · '+escapeHtml(h.sport)+'</div></div><div class="history-score">'+h.homeScore+' – '+h.awayScore+'</div></div>').join(""):'<p class="empty">Completed games will show up here.</p>';
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function stopClock(){state.running=false;if(tick){clearInterval(tick);tick=null;}}
function resetClock(){stopClock();state.remaining=state.periodLength*60;render();save();}
function openGame(){
 state.home=$("homeName").value.trim()||"Home Team";state.away=$("awayName").value.trim()||"Away Team";
 state.periodLength=Math.max(1,Math.min(60,Number($("periodLength").value)||25));state.periodCount=Math.max(1,Math.min(8,Number($("periodCount").value)||2));
 state.scores={home:0,away:0};state.period=1;state.remaining=state.periodLength*60;state.events=[];state.roster=[];state.finished=false;stopClock();
 $("setupPanel").classList.add("hidden");$("scoreboardPanel").classList.remove("hidden");render();save();
}
document.querySelectorAll(".sport").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".sport").forEach(x=>x.classList.remove("active"));b.classList.add("active");state.sport=b.dataset.sport;if(state.sport==="lacrosse"){$("periodLength").value=12;$("periodCount").value=4;}else{$("periodLength").value=25;$("periodCount").value=2;}}));
$("startGame").addEventListener("click",openGame);
$("resetGame").addEventListener("click",()=>{localStorage.removeItem(storeKey);location.reload();});
$("editSetup").addEventListener("click",()=>{$("setupPanel").classList.remove("hidden");$("scoreboardPanel").classList.add("hidden");});
document.querySelectorAll(".score-button").forEach(b=>b.addEventListener("click",()=>addScore(b.dataset.team)));
function addScore(team){
 const scorer=state.roster.filter(p=>p.team===team);const selected=scorer.length?prompt("Who scored? Enter player number or leave blank for unassigned:", ""):null;
 let player="";if(selected){const found=scorer.find(p=>p.number===selected.trim()||p.name.toLowerCase()===selected.trim().toLowerCase());player=found?found.name:selected.trim();}
 const points=state.sport==="lacrosse"?1:1;state.scores[team]+=points;
 state.events.push({team,player,points,period:periodName(),time:$("clock").textContent});render();save();
}
$("clockToggle").addEventListener("click",()=>{if(state.running){stopClock();}else{if(state.remaining===0){toast("Reset the clock to start this period.");return;}state.running=true;tick=setInterval(()=>{if(state.remaining>0)state.remaining--;if(state.remaining===0){stopClock();toast("Period time is up!");}render();save();},1000);}render();save();});
$("clockReset").addEventListener("click",resetClock);
$("nextPeriod").addEventListener("click",()=>{stopClock();if(state.period<state.periodCount){state.period++;resetClock();}else toast("This is the final period.");render();save();});
$("prevPeriod").addEventListener("click",()=>{stopClock();if(state.period>1){state.period--;resetClock();}render();save();});
$("addPlayer").addEventListener("click",()=>{const name=$("playerName").value.trim();if(!name){toast("Enter a player name first.");return;}state.roster.push({name,number:$("playerNumber").value.trim(),team:$("rosterTeam").value});$("playerName").value="";$("playerNumber").value="";render();save();});
$("rosterList").addEventListener("click",e=>{const b=e.target.closest("[data-remove]");if(b){state.roster.splice(Number(b.dataset.remove),1);render();save();}});
$("undoScore").addEventListener("click",()=>{const e=state.events.pop();if(!e){toast("Nothing to undo.");return;}state.scores[e.team]=Math.max(0,state.scores[e.team]-e.points);render();save();toast("Last score removed.");});
$("finishGame").addEventListener("click",()=>{stopClock();state.history.push({home:state.home,away:state.away,homeScore:state.scores.home,awayScore:state.scores.away,sport:state.sport,date:new Date().toLocaleDateString()});state.finished=true;save();render();toast("Final score saved to game history.");});
$("newGame").addEventListener("click",()=>{stopClock();$("setupPanel").classList.remove("hidden");$("scoreboardPanel").classList.add("hidden");$("homeName").value=state.home;$("awayName").value=state.away;});
try{const saved=JSON.parse(localStorage.getItem(storeKey)||"null");if(saved){Object.assign(state,saved);$("homeName").value=state.home;$("awayName").value=state.away;$("periodLength").value=state.periodLength;$("periodCount").value=state.periodCount;document.querySelectorAll(".sport").forEach(b=>b.classList.toggle("active",b.dataset.sport===state.sport));if(state.events||state.scores.home||state.scores.away){$("setupPanel").classList.add("hidden");$("scoreboardPanel").classList.remove("hidden");}render();}}catch(e){console.warn("Could not restore saved game",e);}
if("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
