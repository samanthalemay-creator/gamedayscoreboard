import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, onAuthStateChanged, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyA-lfC5a3Hkqtjj-PuZkxz8QCAPunITTT0",
  authDomain: "gameday-scoreboard.firebaseapp.com",
  projectId: "gameday-scoreboard",
  storageBucket: "gameday-scoreboard.firebasestorage.app",
  messagingSenderId: "10709545187",
  appId: "1:10709545187:web:5abd24129ac2f1f4c015d6"
};
const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);
let currentUser = null, viewOnly = false, roomRef = null, seasonRef = null, unsubscribeRoom = null, unsubscribeSeason = null, applyingRemote = false, startFreshGame = false, editingSetup = false, autoReconnectStarted = false, accessChoiceMade = false, selectedAccessMode = "";
const $ = (id) => document.getElementById(id);
const state = { sport:"soccer", activeGameCode:"", seasonName:"Spring Soccer", seasonRoster:[], seasonStats:{}, myTeamSide:"home", home:"Home Team", away:"Away Team", scores:{home:0,away:0}, period:1, periodCount:2, elapsed:0, running:false, clockStartedAt:null, roster:[], events:[], history:[], finished:false, finishedAt:0 };
let tick = null, seasonNameEdited = false, seasonTeamNameEdited = false, expandedHistoryIndex = -1;
const WEST_HAM_2026_CODE="WESTHAM2026";
const WEST_HAM_2026_ROSTER=["Max LeMay","Avery Close","Axel Heavirland","Jackson Appleby","Luciano Maida","Dominic Pappas","AJ Reich","Sam Renninger","Asher Sorvik","Jace Stuermer","Declan Ward","Micah White","Oliver Brunder","Caden Eliason","Noah Moreno","Julian Robinson","Nico Ronstrom"].map((name,i)=>({id:"westham-2026-"+(i+1),name,number:""}));
const storeKey = "gameday-scoreboard-preview-v1";
let roomWriteQueue = Promise.resolve();
function save(){
 localStorage.setItem(storeKey, JSON.stringify(state));
 if(roomRef && currentUser && !viewOnly && !applyingRemote){
   // Serialize whole-game writes so a slower earlier save cannot finish after
   // a newer score/clock update and overwrite it in Firestore.
   const payload={...state,updatedAt:serverTimestamp()};
   roomWriteQueue=roomWriteQueue.catch(()=>{}).then(()=>setDoc(roomRef,payload)).catch(e=>toast("Sync error: "+e.message));
 }
}
function setConnection(message){ const el=$("connection"); if(el) el.querySelector("span").textContent=message; }
function applyViewOnlyUI(){
 document.body.classList.toggle("view-only",viewOnly);
  $("exitViewOnly").classList.toggle("hidden",!viewOnly);
 $("authPanel").classList.toggle("hidden",viewOnly);
 $("editSetup").classList.toggle("hidden",viewOnly);
 $("clockReset").classList.toggle("hidden",viewOnly);
 $("halfToggle").disabled=viewOnly;
 $("clock").disabled=viewOnly;
 ["home","away"].forEach(team=>{const el=$(team+"Display");el.contentEditable=viewOnly?"false":"true";el.setAttribute("aria-readonly",viewOnly?"true":"false");});
 if(viewOnly){$("gameStatus").innerHTML="<i></i> LIVE VIEW";}
}
function detectOurTeamSide(){
 const identity=(state.seasonTeamName||"").trim().toLocaleLowerCase();
 if(!identity)return;
 if((state.home||"").trim().toLocaleLowerCase()===identity)state.myTeamSide="home";
 else if((state.away||"").trim().toLocaleLowerCase()===identity)state.myTeamSide="away";
}
function syncOurRoster(){state.roster=state.seasonRoster.map(p=>({...p,team:state.myTeamSide}));}
function saveSeason(){if(seasonRef && currentUser && !viewOnly && !applyingRemote){setDoc(seasonRef,{seasonName:state.seasonName,seasonTeamName:state.seasonTeamName,seasonRoster:state.seasonRoster,seasonStats:state.seasonStats,updatedAt:serverTimestamp()}).catch(e=>toast("Season save error: "+e.message));}save();}
async function joinSharedGame(){
 if(!currentUser){toast("Please sign in or join in View Only Mode first."); return false;}
 const raw=$("gameCode").value.trim().toUpperCase().replace(/\s+/g,"");
 if(raw.length<6){toast("Enter a private game code with at least 6 characters."); $("gameCode").focus(); return false;}
 if(unsubscribeRoom){unsubscribeRoom();unsubscribeRoom=null;}
 if(unsubscribeSeason){unsubscribeSeason();unsubscribeSeason=null;}
 setConnection("Connecting · "+raw);
 roomRef=doc(db,"games",raw);
 try{
   const snap=await getDoc(roomRef);
   if(snap.exists() && !startFreshGame){
     const remote=snap.data();
     if(!(state.finishedAt && (!remote.finishedAt || Number(remote.finishedAt)<state.finishedAt))){
       if(remote.finishedAt && remote.finished){remote.scores={home:0,away:0};remote.period=1;remote.elapsed=0;remote.clockStartedAt=null;remote.events=[];}
       applyingRemote=true; Object.assign(state,remote); applyingRemote=false;
     }
     $("periodCount").value=state.periodCount; render();
     $("setupPanel").classList.add("hidden"); $("scoreboardPanel").classList.remove("hidden");
   }else{
     if(viewOnly){roomRef=null;toast("No game was found for that code. Ask a scorekeeper to open the game first.");setConnection("Game not found · "+raw);return false;}
     if(raw===WEST_HAM_2026_CODE){state.home="West Ham";state.away="Opponent";}
     openGame();
   }
   startFreshGame=false;
   editingSetup=false;
   state.activeGameCode=raw;
   $("gameCode").value=raw;
   seasonRef=doc(db,"seasons",raw);
   const seasonSnap=await getDoc(seasonRef);
   if(seasonSnap.exists()){
     const seasonData=seasonSnap.data();
     state.seasonName=raw===WEST_HAM_2026_CODE?"West Ham 2026":(seasonNameEdited?($("seasonName").value.trim()||seasonData.seasonName||state.seasonName):(seasonData.seasonName||state.seasonName));
     state.seasonRoster=(seasonData.seasonRoster||[]).map((p,i)=>({...p,id:p.id||String(i)+"-"+p.name}));
     // Seed this confirmed season only if its saved roster is still empty.
     if(raw===WEST_HAM_2026_CODE&&!state.seasonRoster.length)state.seasonRoster=WEST_HAM_2026_ROSTER.map(p=>({...p}));
     state.seasonStats=seasonData.seasonStats||{};
     state.seasonTeamName=seasonTeamNameEdited?($("seasonTeamName").value.trim()||seasonData.seasonTeamName||""):(seasonData.seasonTeamName||(raw===WEST_HAM_2026_CODE?"West Ham":state[state.myTeamSide]||""));$("seasonTeamName").value=state.seasonTeamName;
     detectOurTeamSide();syncOurRoster();
     if(!viewOnly&&(seasonNameEdited||seasonTeamNameEdited||!seasonData.seasonTeamName||raw===WEST_HAM_2026_CODE&&!(seasonData.seasonRoster||[]).length)) await setDoc(seasonRef,{seasonName:state.seasonName,seasonTeamName:state.seasonTeamName,seasonRoster:state.seasonRoster,seasonStats:state.seasonStats,updatedAt:serverTimestamp()});
   }else{
     // Do not discard a roster already present in local state if the season
     // document is temporarily missing or unavailable during reconnect.
     state.seasonName=raw===WEST_HAM_2026_CODE?"West Ham 2026":$("seasonName").value.trim()||state.seasonName||"Soccer Season";
     state.seasonRoster=raw===WEST_HAM_2026_CODE?WEST_HAM_2026_ROSTER.map(p=>({...p})):(Array.isArray(state.seasonRoster)?state.seasonRoster:[]);
     state.seasonStats=state.seasonStats||{};
     state.seasonTeamName=raw===WEST_HAM_2026_CODE?"West Ham":$("seasonTeamName").value.trim()||state.seasonTeamName||state.home;$("seasonTeamName").value=state.seasonTeamName;
     syncOurRoster();
     if(!viewOnly) await setDoc(seasonRef,{seasonName:state.seasonName,seasonTeamName:state.seasonTeamName,seasonRoster:state.seasonRoster,seasonStats:state.seasonStats,updatedAt:serverTimestamp()});
   }
   $("seasonName").value=state.seasonName;$("seasonTeamName").value=state.seasonTeamName;seasonNameEdited=false;seasonTeamNameEdited=false;detectOurTeamSide();syncOurRoster();render();
   if(unsubscribeSeason)unsubscribeSeason();
   unsubscribeSeason=onSnapshot(seasonRef,s=>{if(s.exists()&&!applyingRemote){const d=s.data();applyingRemote=true;state.seasonName=d.seasonName||state.seasonName;state.seasonTeamName=d.seasonTeamName||state.seasonTeamName;const incomingRoster=Array.isArray(d.seasonRoster)?d.seasonRoster:[];if(incomingRoster.length||!state.seasonRoster.length)state.seasonRoster=incomingRoster;state.seasonStats=d.seasonStats||state.seasonStats||{};detectOurTeamSide();syncOurRoster();applyingRemote=false;render();}},e=>toast("Season sync error: "+e.message));
   unsubscribeRoom=onSnapshot(roomRef,s=>{
     if(s.exists() && !applyingRemote){
       const remote=s.data();
       // A delayed write from a device with an older game state must not
       // resurrect the score after this device has finished the game.
       if(state.finishedAt && (!remote.finishedAt || Number(remote.finishedAt)<state.finishedAt)) return;
       if(remote.finishedAt && remote.finished){remote.scores={home:0,away:0};remote.period=1;remote.elapsed=0;remote.clockStartedAt=null;remote.events=[];}
       // The season document is the source of truth for roster and goal totals.
       // A game snapshot may contain an older copy, so preserve season data
       // while applying the shared match state.
       const savedSeasonRoster=state.seasonRoster;
       const savedSeasonStats=state.seasonStats;
       applyingRemote=true;
       Object.assign(state,remote);
       state.seasonRoster=savedSeasonRoster;
       state.seasonStats=savedSeasonStats;
       syncOurRoster();
       delete state.updatedAt;
       applyingRemote=false; render();
       if(state.running && !tick){tick=setInterval(render,250);}
       if(!state.running && tick){clearInterval(tick);tick=null;}
     }
   },e=>{setConnection("Connection problem · "+raw);toast("Live sync error: "+e.message);});
   setConnection("Connected · "+raw);
   $("setupNote").textContent=viewOnly?"Watching live · View Only Mode.":"Shared game connected. Changes sync to everyone using this code.";
   applyViewOnlyUI();
   // Joining an existing room is read-only: do not write the just-restored
   // local copy back over the shared game. New rooms are saved by openGame().
   return true;
 }catch(e){roomRef=null;setConnection("Connection failed · "+raw);toast("Could not connect: "+e.message);return false;}
}
$("chooseScorekeeper").addEventListener("click",async()=>{
 selectedAccessMode="scorekeeper";
 accessChoiceMade=true;
 $("accessModePrompt").classList.add("hidden");
 if(auth.currentUser&&auth.currentUser.isAnonymous){
   try{await signOut(auth);}catch(e){toast("Could not switch modes: "+e.message);}
   return;
 }
 viewOnly=false;
 applyViewOnlyUI();
 if(auth.currentUser){
   $("authStatus").textContent="Signed in as "+auth.currentUser.email;
   if(state.activeGameCode)connectSavedGame();
 }else{
   $("authPanel").scrollIntoView({behavior:"smooth",block:"center"});
   $("email").focus();
 }
});
$("chooseViewOnly").addEventListener("click",async()=>{
 const code=$("accessViewerCode").value.trim().toUpperCase().replace(/\s+/g,"");
 if(code.length<6){toast("Enter the shared game code.");$("accessViewerCode").focus();return;}
 selectedAccessMode="viewOnly";
 accessChoiceMade=true;
 state.activeGameCode=code;
 $("gameCode").value=code;
 $("viewerCode").value=code;
 $("accessModePrompt").classList.add("hidden");
 try{
   if(auth.currentUser&&!auth.currentUser.isAnonymous)await signOut(auth);
   if(!auth.currentUser)await signInAnonymously(auth);
   else{
     viewOnly=true;
     applyViewOnlyUI();
     await connectSavedGame();
   }
 }catch(e){
   toast("Could not open View Only: "+e.message);
   $("accessModePrompt").classList.remove("hidden");
 }
});
$("exitViewOnly").addEventListener("click",async()=>{
 if(!viewOnly)return;
 if(unsubscribeRoom)unsubscribeRoom();
 if(unsubscribeSeason)unsubscribeSeason();
 unsubscribeRoom=null;unsubscribeSeason=null;roomRef=null;seasonRef=null;
 try{
   await signOut(auth);
   viewOnly=false;
   applyViewOnlyUI();
   setConnection("Signed out · sign in to scorekeep");
   toast("View Only ended. You can now sign in as a scorekeeper.");
 }catch(e){viewOnly=true;applyViewOnlyUI();toast("Could not exit View Only: "+e.message);}
});
$("joinViewOnly").addEventListener("click",async()=>{
 const code=$("viewerCode").value.trim().toUpperCase().replace(/\s+/g,"");
 if(code.length<6){toast("Enter the shared game code.");$("viewerCode").focus();return;}
 if(auth.currentUser&&!auth.currentUser.isAnonymous){toast("Please sign out of the scorekeeper account before joining as a viewer.");return;}
 $("joinViewOnly").disabled=true;
 $("gameCode").value=code;
 autoReconnectStarted=true;
 try{
   if(!auth.currentUser) await signInAnonymously(auth);
   viewOnly=true;
   await joinSharedGame();
 }catch(e){toast("Could not join in View Only Mode: "+e.message);}
 finally{autoReconnectStarted=false;$("joinViewOnly").disabled=false;}
});
$("signIn").addEventListener("click",async()=>{
 const email=$("email").value.trim(),password=$("password").value;
 try{await signInWithEmailAndPassword(auth,email,password);toast("Signed in.");}
 catch(e){toast(e.message);}
});
$("togglePassword").addEventListener("click",event=>{
 event.preventDefault();
 event.stopPropagation();
 const field=$("password");
 const button=$("togglePassword");
 const showing=field.getAttribute("type")==="password";
 field.setAttribute("type",showing?"text":"password");
 button.replaceChildren(document.createTextNode(showing?"Hide":"Show"));
 button.setAttribute("aria-pressed",showing?"true":"false");
 button.setAttribute("aria-label",showing?"Hide password":"Show password");
});
$("forgotPassword").addEventListener("click",async()=>{
 const email=$("email").value.trim();
 if(!email){toast("Enter your email address first.");$("email").focus();return;}
 try{await sendPasswordResetEmail(auth,email);toast("Password reset email sent. Check your inbox.");}
 catch(e){toast(e.code==="auth/user-not-found"?"No account was found for that email address.":e.message);}
});
$("createAccount").addEventListener("click",async()=>{
 const email=$("email").value.trim(),password=$("password").value;
 try{await createUserWithEmailAndPassword(auth,email,password);toast("Account created!");}
 catch(e){toast(e.message);}
});
$("signOut").addEventListener("click",async()=>{if(unsubscribeRoom)unsubscribeRoom();if(unsubscribeSeason)unsubscribeSeason();unsubscribeRoom=null;unsubscribeSeason=null;roomRef=null;seasonRef=null;await signOut(auth);setConnection("Signed out");});
async function connectSavedGame(){
 if(!state.activeGameCode||autoReconnectStarted)return;
 autoReconnectStarted=true;
 $("gameCode").value=state.activeGameCode;
 if(selectedAccessMode==="viewOnly")$("viewerCode").value=state.activeGameCode;
 setConnection("Reconnecting · "+state.activeGameCode);
 try{
   const connected=await joinSharedGame();
   if(!connected&&selectedAccessMode==="viewOnly")$("accessModePrompt").classList.remove("hidden");
   return connected;
 }finally{autoReconnectStarted=false;}
}
onAuthStateChanged(auth,user=>{
 currentUser=user;
 viewOnly=!!(user&&user.isAnonymous&&selectedAccessMode==="viewOnly");
 applyViewOnlyUI();
 const authPanel=$("authPanel"), setupPanel=$("setupPanel");
 if(user&&!viewOnly){
   if(setupPanel.nextElementSibling!==authPanel)setupPanel.insertAdjacentElement("afterend",authPanel);
   $("password").value="";
   $("password").type="password";
   $("togglePassword").textContent="Show";
   $("togglePassword").setAttribute("aria-pressed","false");
   $("togglePassword").setAttribute("aria-label","Show password");
 }else{
   if(authPanel.nextElementSibling!==setupPanel)setupPanel.parentNode.insertBefore(authPanel,setupPanel);
 }
 $("authStatus").textContent=user?(viewOnly?"Watching as a guest · View Only":(user.isAnonymous?"Choose a mode to continue":"Signed in as "+user.email)):"Sign in or create an account to share games";
 $("signOut").classList.toggle("hidden",!user||viewOnly);
 $("signIn").classList.toggle("hidden",!!user);
 $("createAccount").classList.toggle("hidden",!!user);
 $("forgotPassword").classList.toggle("hidden",!!user);
 const correctMode=user&&((selectedAccessMode==="viewOnly"&&user.isAnonymous)||(selectedAccessMode==="scorekeeper"&&!user.isAnonymous));
 if(accessChoiceMade&&correctMode&&state.activeGameCode){
   if(!roomRef&&!autoReconnectStarted)connectSavedGame();
 }else if(user&&!roomRef){
   setConnection(accessChoiceMade?"Signed in · not connected":"Choose how to use the scoreboard");
 }else if(!user){
   setConnection("Choose how to use the scoreboard");
   if(unsubscribeRoom)unsubscribeRoom();
   if(unsubscribeSeason)unsubscribeSeason();
   unsubscribeRoom=null;unsubscribeSeason=null;roomRef=null;seasonRef=null;
 }
});
function toast(msg){ const el=$("toast"); el.textContent=msg; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2200); }
function ordinal(n){return n===1?"1st":n===2?"2nd":n===3?"3rd":n+"th";}
function periodName(){ return state.periodCount===2?(state.period===1?"1st Half":"2nd Half"):ordinal(state.period)+" Period"; }
function elapsedNow(){ return state.running && state.clockStartedAt ? state.elapsed + Math.max(0,Math.floor((Date.now()-state.clockStartedAt)/1000)) : state.elapsed; }
function updateClockDisplay(){
 const elapsed=elapsedNow();
 $("clock").textContent=String(Math.floor(elapsed/60)).padStart(2,"0")+":"+String(elapsed%60).padStart(2,"0");
 $("clockState").textContent=state.running?"Tap time to pause":"Tap time to start";
 $("clock").setAttribute("aria-label",state.running?"Pause game clock":"Start game clock");
}
function syncClockTicker(){
 if(state.running){
  if(!state.clockStartedAt)state.clockStartedAt=Date.now();
  if(!tick)tick=setInterval(updateClockDisplay,250);
  updateClockDisplay();
 }else if(tick){clearInterval(tick);tick=null;}
}
["home","away"].forEach(team=>{
 const el=$(team+"Display");
 el.addEventListener("input",()=>{state[team]=el.textContent.trim();});
 el.addEventListener("blur",()=>{state[team]=el.textContent.trim()|| (team==="home"?"Home Team":"Away Team");el.textContent=state[team];detectOurTeamSide();syncOurRoster();render();save();});
});
function render(){
  const gameStatus=$("gameStatus");
  if(gameStatus) gameStatus.innerHTML="<i></i> "+(state.finished?"GAME FINISHED":"GAME IN PROGRESS");
  $("homeDisplay").textContent=state.home; $("awayDisplay").textContent=state.away;
  $("homeScore").textContent=state.scores.home; $("awayScore").textContent=state.scores.away;
  $("halfToggle").textContent=String(state.period); $("halfToggle").setAttribute("aria-label","Current half "+state.period+". Tap to switch halves");
  updateClockDisplay();
  $("rosterList").innerHTML=state.roster.length?state.roster.map((p,i)=>{const goals=Number(state.seasonStats[p.name]||0);return '<div class="roster-item"><span><b>#'+escapeHtml(p.number||"—")+'</b> '+escapeHtml(p.name)+' <span class="player-meta">· '+goals+' season goals</span></span><span class="roster-item-actions"><span class="season-goal-adjust"><button type="button" data-season-adjust="-1" data-player="'+escapeHtml(p.name)+'" aria-label="Subtract one season goal from '+escapeHtml(p.name)+'" '+(goals<=0?"disabled":"")+'>−</button><button type="button" data-season-adjust="1" data-player="'+escapeHtml(p.name)+'" aria-label="Add one season goal for '+escapeHtml(p.name)+'">+</button></span><button class="text-button" data-remove="'+i+'">Remove</button></span></div>';}).join(""):'<p class="empty">Add players to your season roster.</p>';
  $("timeline").innerHTML=state.events.length?[...state.events].reverse().map((e)=>'<div class="timeline-item"><div><strong>'+escapeHtml(e.team==="home"?state.home:state.away)+' · '+escapeHtml(e.player||"Unassigned scorer")+'</strong><div class="event-meta">'+escapeHtml(e.period)+' · '+e.time+'</div></div><b>+'+e.points+'</b></div>').join(""):'<p class="empty">Scores will appear here as the game unfolds.</p>';
  const seasonTeam=(state.seasonTeamName||"").trim().toLocaleLowerCase();
  let wins=0,losses=0,ties=0,goalsFor=0,goalsAgainst=0;
  state.history.forEach(game=>{
    const isHome=(game.home||"").trim().toLocaleLowerCase()===seasonTeam;
    const isAway=(game.away||"").trim().toLocaleLowerCase()===seasonTeam;
    // Count only games that identify this team on exactly one side.
    if(isHome===isAway)return;
    const scored=Number(isHome?game.homeScore:game.awayScore)||0;
    const conceded=Number(isHome?game.awayScore:game.homeScore)||0;
    goalsFor+=scored;goalsAgainst+=conceded;
    if(scored>conceded)wins++;
    else if(scored<conceded)losses++;
    else ties++;
  });
  const played=wins+losses+ties;
  $("seasonRecord").textContent=wins+"–"+losses+"–"+ties;
  $("seasonGoalsFor").textContent=goalsFor;
  $("seasonGoalsAgainst").textContent=goalsAgainst;
  $("seasonGamesPlayed").textContent=played;
  const leaders=Object.entries(state.seasonStats||{}).sort((x,y)=>Number(y[1])-Number(x[1]));
  $("seasonTopScorer").textContent=leaders.length&&Number(leaders[0][1])>0?leaders[0][0]+" · "+leaders[0][1]+" goals":"No goals yet";
  $("historyList").innerHTML=state.history.length?[...state.history].map((h,i)=>({h,i})).reverse().map(({h,i})=>{const expanded=expandedHistoryIndex===i;const events=Array.isArray(h.events)?h.events:[];const rundown=events.length?events.map(e=>'<div class="history-event"><div><b>'+escapeHtml(e.team==="home"?h.home:h.away)+' · '+escapeHtml(e.player||"Unassigned scorer")+'</b><div class="event-meta">'+escapeHtml(e.period||"")+' · '+escapeHtml(e.time||"")+'</div></div><strong>+'+Number(e.points||1)+'</strong></div>').join(''):'<p class="empty history-no-events">'+(h.events?"No scoring events were recorded for this game.":"Play-by-play is available for games completed after this update.")+'</p>';return '<div class="history-entry"><div class="history-item"><div><button class="history-expand" type="button" data-toggle-history="'+i+'" aria-expanded="'+expanded+'">'+(expanded?"▾":"▸")+' '+escapeHtml(h.home)+' vs '+escapeHtml(h.away)+'</button><div class="history-date">'+escapeHtml(h.date)+'</div></div><div class="history-actions"><div class="history-score">'+h.homeScore+' – '+h.awayScore+'</div><button class="text-button danger-text" data-delete-history="'+i+'" aria-label="Delete this game from history">Delete</button></div></div>'+(expanded?'<div class="history-rundown">'+rundown+'</div>':'')+'</div>';}).join(''):'<p class="empty">Completed games will show up here.</p>';
 syncClockTicker();
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function stopClock(){if(state.running)state.elapsed=elapsedNow();state.running=false;state.clockStartedAt=null;if(tick){clearInterval(tick);tick=null;}}
function resetClock(){stopClock();state.elapsed=0;render();save();}
function openGame(){
 state.seasonName=$("seasonName").value.trim()||state.seasonName||"Soccer Season";state.seasonTeamName=$("seasonTeamName").value.trim()||state.seasonTeamName||"West Ham";
 detectOurTeamSide();syncOurRoster();state.periodCount=Math.max(1,Math.min(8,Number($("periodCount").value)||2));
 state.scores={home:0,away:0};state.period=1;state.elapsed=0;state.clockStartedAt=null;state.events=[];syncOurRoster();state.finished=false;state.finishedAt=0;stopClock();
 $("setupPanel").classList.add("hidden");$("scoreboardPanel").classList.remove("hidden");render();save();
}

$("seasonName").addEventListener("input",()=>{seasonNameEdited=true;});$("seasonTeamName").addEventListener("input",()=>{seasonTeamNameEdited=true;});
$("startGame").addEventListener("click",async()=>{ const button=$("startGame"); button.disabled=true; button.textContent="Connecting…"; try { await joinSharedGame(); } finally { button.disabled=false; button.innerHTML="Open scoreboard <span>→</span>"; }});
$("resetGame").addEventListener("click",()=>{localStorage.removeItem(storeKey);location.reload();});
$("editSetup").addEventListener("click",()=>{editingSetup=true;$("seasonName").value=state.seasonName;$("seasonTeamName").value=state.seasonTeamName||"";$("gameCode").value=state.activeGameCode;$("setupPanel").classList.remove("hidden");$("setupPanel").scrollIntoView({behavior:"smooth",block:"start"});});
["home","away"].forEach(team=>{
 const score=$(`${team}Score`);
 score.setAttribute("role","button");
 score.setAttribute("tabindex","0");
 score.setAttribute("aria-label","Add a goal for "+state[team]);
 score.addEventListener("click",()=>beginScore(team));
 score.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();beginScore(team);}});
});
$("goalPromptSave").addEventListener("click",()=>{
 if(pendingScoringTeam&&pendingScoringEventId){
   const player=$("goalPromptScorer").value;
   const event=state.events.find(item=>item.id===pendingScoringEventId);
   if(event&&player){event.player=player;state.seasonStats[player]=(state.seasonStats[player]||0)+event.points;render();saveSeason();}
   closeGoalPrompt();
 }
});
$("goalPromptUnassigned").addEventListener("click",()=>{
 if(pendingScoringTeam){closeGoalPrompt();}
});
$("goalPromptCancel").addEventListener("click",closeGoalPrompt);
$("goalPrompt").addEventListener("click",event=>{if(event.target===$("goalPrompt"))closeGoalPrompt();});

document.querySelectorAll(".score-button").forEach(b=>b.addEventListener("click",()=>addScore(b.dataset.team)));
let pendingScoringTeam=null, pendingScoringEventId=null;
function beginScore(team){
 if(viewOnly)return;
 if(team===state.myTeamSide){
   pendingScoringTeam=team;
   pendingScoringEventId=addScore(team,"");
   $("goalPromptTitle").textContent="Who scored for "+state[team]+"?";
   const select=$("goalPromptScorer");
   const players=state.roster||[];
   select.innerHTML='<option value="">Choose a player…</option>'+players.map(p=>'<option value="'+escapeHtml(p.name)+'">'+(p.number?"#"+escapeHtml(p.number)+" · ":"")+escapeHtml(p.name)+'</option>').join("");
   $("goalPrompt").classList.remove("hidden");
   $("goalPrompt").setAttribute("aria-hidden","false");
   select.focus();
 }else{
   addScore(team,"");
 }
}
function closeGoalPrompt(){
 $("goalPrompt").classList.add("hidden");
 $("goalPrompt").setAttribute("aria-hidden","true");
 pendingScoringTeam=null;
 pendingScoringEventId=null;
}
function addScore(team, playerOverride){
 const player=typeof playerOverride==="string"?playerOverride:"";
 const points=1;state.scores[team]+=points;
 const eventId=crypto.randomUUID?crypto.randomUUID():String(Date.now())+"-"+Math.random().toString(36).slice(2);
 state.events.push({id:eventId,team,player,points,period:periodName(),time:$("clock").textContent});if(player)state.seasonStats[player]=(state.seasonStats[player]||0)+1;render();saveSeason();return eventId;
}
function toggleGameClock(){if(viewOnly)return;if(state.finished){toast("Finish Game has been selected. Start a new game to run the clock.");return;}if(state.running){stopClock();}else{state.running=true;state.clockStartedAt=Date.now();}updateClockDisplay();syncClockTicker();save();}
$("clock").addEventListener("click",toggleGameClock);
$("clockReset").addEventListener("click",resetClock);
$("halfToggle").addEventListener("click",event=>{event.preventDefault();if(state.running)stopClock();state.period=state.period===1?2:1;state.running=false;state.elapsed=0;state.clockStartedAt=null;render();save();toast("Switched to "+periodName()+". Clock reset.");});
$("addPlayer").addEventListener("click",()=>{const name=$("playerName").value.trim();if(!name){toast("Enter a player name first.");return;}const player={id:(crypto.randomUUID?crypto.randomUUID():String(Date.now())),name,number:$("playerNumber").value.trim()};state.seasonRoster.push(player);syncOurRoster();$("playerName").value="";$("playerNumber").value="";render();saveSeason();});
$("rosterList").addEventListener("click",e=>{
 const adjust=e.target.closest("[data-season-adjust]");
 if(adjust){
   const player=adjust.dataset.player,delta=Number(adjust.dataset.seasonAdjust);
   if(!player||![-1,1].includes(delta))return;
   const current=Number(state.seasonStats[player]||0);
   if(delta<0){if(current<=0)return;if(!confirm("Subtract one season goal from "+player+"? This changes season totals only; game scores and history will not change."))return;}
   state.seasonStats[player]=Math.max(0,current+delta);
   render();saveSeason();toast((delta<0?"Removed":"Added")+" one season goal for "+player+".");
   return;
 }
 const b=e.target.closest("[data-remove]");
 if(b){const removed=state.roster.splice(Number(b.dataset.remove),1)[0];if(removed)state.seasonRoster=state.seasonRoster.filter(p=>p.id!==removed.id);syncOurRoster();render();saveSeason();}
});
$("undoScore").addEventListener("click",()=>{const e=state.events.pop();if(!e){toast("Nothing to undo.");return;}state.scores[e.team]=Math.max(0,state.scores[e.team]-e.points);if(e.player)state.seasonStats[e.player]=Math.max(0,(state.seasonStats[e.player]||0)-e.points);render();saveSeason();toast("Last score removed.");});
document.querySelectorAll("[data-undo-team]").forEach(b=>b.addEventListener("click",()=>removeGoal(b.dataset.undoTeam)));
function removeGoal(team){
 const index=state.events.map((event,i)=>({event,i})).filter(x=>x.event.team===team).map(x=>x.i).pop();
 if(index===undefined){toast("No "+team+" goal to remove.");return;}
 const [event]=state.events.splice(index,1);
 state.scores[team]=Math.max(0,state.scores[team]-event.points);
 if(event.player)state.seasonStats[event.player]=Math.max(0,(state.seasonStats[event.player]||0)-event.points);
 render();saveSeason();toast("Last "+team+" goal removed.");
}
$("historyList").addEventListener("click",e=>{const toggle=e.target.closest("[data-toggle-history]");if(toggle){const index=Number(toggle.dataset.toggleHistory);expandedHistoryIndex=expandedHistoryIndex===index?-1:index;render();return;}const b=e.target.closest("[data-delete-history]");if(!b)return;const index=Number(b.dataset.deleteHistory);if(!Number.isInteger(index)||!state.history[index])return;if(!confirm("Delete this game from history? This will remove it for everyone sharing this season."))return;state.history.splice(index,1);if(expandedHistoryIndex===index)expandedHistoryIndex=-1;else if(expandedHistoryIndex>index)expandedHistoryIndex--;render();save();toast("Game removed from history.");});
$("clearHistory").addEventListener("click",()=>{if(!state.history.length){toast("Game history is already empty.");return;}if(!confirm("Clear all completed games from history? This will remove them for everyone sharing this season."))return;state.history=[];render();save();toast("Game history cleared.");});
$("finishGame").addEventListener("click",()=>{
 // Archive only once, but always apply the reset. This also lets a second
 // tap recover if a stale device snapshot restored the finished score.
 if(!state.finished){
   state.history.push({home:state.home,away:state.away,homeScore:state.scores.home,awayScore:state.scores.away,date:new Date().toLocaleDateString(),events:state.events.map(event=>({...event}))});
 }
 stopClock();
 state.finished=true;
 state.finishedAt=Date.now();
 state.scores={home:0,away:0};
 state.period=1;
 state.elapsed=0;
 state.clockStartedAt=null;
 state.events=[];
 render();
 save();
 toast("Final score saved. Scoreboard cleared for the next game.");
});
$("newGame").addEventListener("click",()=>{if(!confirm("Start a new game? The current scoreboard will reset, but season goals and game history will stay."))return;stopClock();state.scores={home:0,away:0};state.period=1;state.elapsed=0;state.clockStartedAt=null;state.events=[];state.finished=false;state.finishedAt=0;render();save();toast("New game ready. Update the team names on the scoreboard.");});
try{const saved=JSON.parse(localStorage.getItem(storeKey)||"null");if(saved){Object.assign(state,saved);if(!state.activeGameCode)state.activeGameCode="";if(state.activeGameCode)$("gameCode").value=state.activeGameCode;if(typeof saved.elapsed!=="number")state.elapsed=0;$("periodCount").value=state.periodCount;$("seasonName").value=state.seasonName;$("seasonTeamName").value=state.seasonTeamName||"West Ham";if(state.events||state.scores.home||state.scores.away){$("setupPanel").classList.add("hidden");$("scoreboardPanel").classList.remove("hidden");}render();}}catch(e){console.warn("Could not restore saved game",e);}
$("accessViewerCode").value=state.activeGameCode||$("gameCode").value||WEST_HAM_2026_CODE;
if("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
