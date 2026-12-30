const editor = document.getElementById('codeEditor');
const terminal = document.getElementById('terminal');
const runBtn = document.getElementById('runCode');
const runMessage = document.getElementById('runMessage');
const runtimeStatus = document.getElementById('runtimeStatus');
const historyList = document.getElementById('historyList');
const sampleCode = editor.value;
// Replace these two placeholders with your Cloudflare Turnstile site key and Worker URL.
const TURNSTILE_SITE_KEY = 'PASTE_YOUR_TURNSTILE_SITE_KEY_HERE';
const SECURITY_API_URL = 'https://YOUR-WORKER-NAME.YOUR-SUBDOMAIN.workers.dev/verify';
let turnstileWidgetId = null;
let turnstileToken = '';
let lastRunAt = 0;
let pyodide = null;
let loading = null;
let runs = [];
try { runs = JSON.parse(sessionStorage.getItem('riyaPythonRuns') || '[]'); } catch { runs = []; }

function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function setTerminal(text, isError=false){
  const line=document.createElement('div');
  line.style.color=isError?'#ff929c':'#d8f2e5';
  line.textContent=text;
  terminal.appendChild(line); terminal.scrollTop=terminal.scrollHeight;
}
function persistRuns(){sessionStorage.setItem('riyaPythonRuns',JSON.stringify(runs));renderHistory();}
function renderHistory(){
  if(!runs.length){historyList.innerHTML='<div class="empty-state">No runs yet. Your code history will appear here after you run a program.</div>';return;}
  historyList.innerHTML='';
  runs.slice().reverse().forEach((r,idx)=>{
    const item=document.createElement('div');item.className='history-item';
    item.innerHTML=`<div class="history-number">${runs.length-idx}</div><div><b>${escapeHtml(r.label)}</b><small>${escapeHtml(r.time)} · ${r.ok?'Completed':'Error'} · ${r.output.length} output characters</small></div><div class="history-actions"><button data-action="view" data-index="${runs.length-1-idx}">View</button><button data-action="load" data-index="${runs.length-1-idx}">Edit code</button></div>`;
    historyList.appendChild(item);
  });
}
historyList.addEventListener('click',e=>{
  const b=e.target.closest('button[data-action]');if(!b)return;
  const r=runs[Number(b.dataset.index)];if(!r)return;
  if(b.dataset.action==='load'){editor.value=r.code;updateLineCount();document.getElementById('studio').scrollIntoView({behavior:'smooth'});}
  else{terminal.innerHTML='<div class="terminal-welcome">Saved run · '+escapeHtml(r.time)+'</div>';setTerminal(r.output||'(No output)');document.getElementById('studio').scrollIntoView({behavior:'smooth'});}
});
function updateLineCount(){document.getElementById('lineCount').textContent=editor.value.split('\n').length+' lines';}
editor.addEventListener('input',updateLineCount);updateLineCount();renderHistory();

function securityConfigured(){
  return !TURNSTILE_SITE_KEY.startsWith('PASTE_') && !SECURITY_API_URL.includes('YOUR-WORKER');
}
function setupTurnstile(){
  if(!securityConfigured()){
    // Public static hosting has no private server secret. Keep the editor usable;
    // show clearly that server-side bot checks are not active until configured.
    runBtn.disabled=false;
    runMessage.textContent='Ready — Python can run now. Optional human verification is not configured yet.';
    document.getElementById('securityMessage').textContent='Basic browser-side safeguards are active. Add Cloudflare Turnstile + Worker settings to enable server-verified bot protection.';
    return;
  }
  if(!window.turnstile){setTimeout(setupTurnstile,400);return;}
  if(turnstileWidgetId!==null)return;
  runBtn.disabled=true;
  turnstileWidgetId=window.turnstile.render('#turnstileWidget',{sitekey:TURNSTILE_SITE_KEY,theme:'dark',callback:(token)=>{turnstileToken=token;runBtn.disabled=false;runMessage.textContent='Human verification complete. You can run code.';},'expired-callback':()=>{turnstileToken='';runBtn.disabled=true;runMessage.textContent='Verification expired. Please verify again.';},'error-callback':()=>{turnstileToken='';runBtn.disabled=true;runMessage.textContent='Verification could not load. Please refresh.';}});
  document.getElementById('securityMessage').textContent='Complete the human verification to enable a protected run.';
}
window.addEventListener('load',setupTurnstile);
async function verifyHuman(){
  if(!securityConfigured())return true;
  if(!turnstileToken)throw new Error('Please complete the human verification first.');
  const token=turnstileToken;turnstileToken='';runBtn.disabled=true;
  try {
    const response=await fetch(SECURITY_API_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok || !data.ok)throw new Error(data.message||'Security verification failed. Please try again.');
    return true;
  } finally {
    if(window.turnstile && turnstileWidgetId!==null)window.turnstile.reset(turnstileWidgetId);
  }
}

async function getPython(){
  if(pyodide)return pyodide;
  if(loading)return loading;
  if(!window.loadPyodide)throw new Error('Python engine could not load. Check your internet connection and refresh the page.');
  loading=(async()=>{
    runtimeStatus.innerHTML='<i></i> Loading Python engine…';
    const p=await loadPyodide();
    pyodide=p;
    runtimeStatus.classList.add('ready');
    runtimeStatus.innerHTML='<i></i> Python 3 ready';
    return p;
  })();
  return loading;
}
runBtn.addEventListener('click',async()=>{
  const code=editor.value;
  if(!code.trim()){runMessage.textContent='Write some Python code first.';return;}
  if(code.length>20000){runMessage.textContent='Code is too long. Please keep each run under 20,000 characters.';return;}
  if(Date.now()-lastRunAt<2500){runMessage.textContent='Please wait a moment before running again.';return;}
  runBtn.disabled=true;runBtn.textContent='Verifying…';runMessage.textContent='Checking human verification and rate limit…';
  terminal.innerHTML='<div class="terminal-welcome">Riya Python Terminal <span>● running</span></div>';
  let output='',ok=true;
  try{
    await verifyHuman();
    lastRunAt=Date.now();
    const p=await getPython();
    p.setStdout({batched:s=>{output+=s+'\n';setTerminal(s);}});
    p.setStderr({batched:s=>{output+=s+'\n';setTerminal(s,true);}});
    p.setStdin({stdin:()=>{
      const answer=window.prompt('Python input() is asking for a value:');
      if(answer===null)return 10;
      const chars=answer+'\n';
      if(!window.__riyaInputQueue)window.__riyaInputQueue=[];
      window.__riyaInputQueue.push(...Array.from(chars).map(ch=>ch.charCodeAt(0)));
      return window.__riyaInputQueue.shift() ?? 10;
    }});
    await p.runPythonAsync(code);
    if(!output){output='(Program finished with no printed output)';setTerminal(output);}
    runMessage.textContent='✓ Code executed successfully';
  }catch(err){
    ok=false;output=String(err);setTerminal(output,true);runMessage.textContent='Execution finished with an error';
  }finally{
    const now=new Date();
    runs.push({code,output,ok,time:now.toLocaleString(),label:code.split('\n').find(x=>x.trim()&&!x.trim().startsWith('#'))?.trim().slice(0,48)||'Python program'});
    persistRuns();
    runBtn.textContent='▶  Run code';
    runBtn.disabled=securityConfigured() ? !turnstileToken : false;
  }
});
document.getElementById('clearOutput').addEventListener('click',()=>{terminal.innerHTML='<div class="terminal-welcome">Riya Python Terminal <span>● ready</span></div>';runMessage.textContent='Output cleared.';});
document.getElementById('resetCode').addEventListener('click',()=>{editor.value=sampleCode;updateLineCount();});
document.getElementById('clearHistory').addEventListener('click',()=>{runs=[];persistRuns();});
document.getElementById('menuToggle').addEventListener('click',()=>document.getElementById('mainNav').classList.toggle('open'));
document.querySelectorAll('#mainNav a').forEach(a=>a.addEventListener('click',()=>document.getElementById('mainNav').classList.remove('open')));
document.querySelectorAll('.nav-menu-trigger').forEach(btn=>btn.addEventListener('click',()=>{
  const menu=btn.closest('.nav-menu');const open=menu.classList.toggle('expanded');btn.setAttribute('aria-expanded',String(open));
  document.querySelectorAll('.nav-menu').forEach(other=>{if(other!==menu){other.classList.remove('expanded');other.querySelector('.nav-menu-trigger').setAttribute('aria-expanded','false');}});
}));
document.querySelectorAll('.nav-dropdown a').forEach(a=>a.addEventListener('click',()=>{
  const example=a.dataset.loadExample;
  if(example==='hello')editor.value='print("Hello, world!")\nprint("Welcome to Riya Gollen Python Studio!")';
  if(example==='loop')editor.value='for number in range(1, 6):\n    print("Python practice", number)';
  if(example){updateLineCount();}
  a.closest('.nav-menu').classList.remove('expanded');a.closest('.nav-menu').querySelector('.nav-menu-trigger').setAttribute('aria-expanded','false');
  document.getElementById('mainNav').classList.remove('open');
}));
document.addEventListener('click',e=>{if(!e.target.closest('.nav-menu'))document.querySelectorAll('.nav-menu').forEach(m=>{m.classList.remove('expanded');m.querySelector('.nav-menu-trigger').setAttribute('aria-expanded','false');});});

document.getElementById('feedbackForm').addEventListener('submit',e=>{
  e.preventDefault();
  const name=document.getElementById('visitorName').value.trim();
  const email=document.getElementById('visitorEmail').value.trim();
  const message=document.getElementById('feedbackMessage').value.trim();
  const subject=encodeURIComponent('Feedback for Riya Gollen Python Code Studio');
  const body=encodeURIComponent(`Name: ${name}\nEmail: ${email}\n\nFeedback:\n${message}`);
  document.getElementById('formNote').textContent='Opening your email app… Please review and press Send there.';
  window.location.href=`mailto:ravingollen1@gmail.com?subject=${subject}&body=${body}`;
});

const steps=[
 ['Welcome to Python Studio','Welcome to Riya Gollen Python Code Studio. Let’s get coding!','⌨','Welcome to Riya Gollen Python Code Studio. Let us get coding!'],
 ['1. Write your code','Type Python into the editor. Try a print statement.','{ }','Write Python in the editor, or choose a ready-made example from the Run Python menu.'],
 ['2. Run your program','Click Run code. Python runs right here in your browser.','▶','Click Run Code. Your Python program runs directly in your browser.'],
 ['3. Read the output','Your result appears in the terminal panel.','▤','Read your result in the terminal. Error messages will appear here too.'],
 ['4. Revisit your runs','Open My Workspace to review previous programs.','◷','Open My Workspace to view earlier runs, see their output, or reload old code.'],
 ['You are ready to create!','Experiment, practise and keep learning Python.','✦','You are ready. Experiment, run more programs, and keep learning Python. Happy coding!' ]
];
let tutorialTimer=null,stepIndex=0,elapsed=0;
const tutorialPlay=document.getElementById('tutorialPlay');
function speakTutorial(text){
  if(!('speechSynthesis' in window))return;
  window.speechSynthesis.cancel();
  const utterance=new SpeechSynthesisUtterance(text);
  utterance.rate=1.35;utterance.pitch=1;utterance.volume=1;
  const voices=window.speechSynthesis.getVoices();
  const english=voices.find(v=>/^en(-|_)/i.test(v.lang));if(english)utterance.voice=english;
  window.speechSynthesis.speak(utterance);
}
function showStep(i){const s=steps[i];document.getElementById('tutorialVisual').innerHTML=`<div class="tutorial-icon">${s[2]}</div><strong>${s[0]}</strong><small>RIYA GOLLEN · PYTHON CODE STUDIO</small>`;document.getElementById('tutorialSubtitle').textContent=s[1];document.getElementById('tutorialProgress').style.width=((i+1)/steps.length*100)+'%';document.getElementById('tutorialTime').textContent='00:'+String(Math.min(30,Math.round(elapsed))).padStart(2,'0');}
function stopTutorial(){clearInterval(tutorialTimer);tutorialTimer=null;tutorialPlay.textContent='▶';}
tutorialPlay.addEventListener('click',()=>{
 if(tutorialTimer){stopTutorial();if('speechSynthesis' in window)window.speechSynthesis.cancel();return;}
 if(elapsed>=30){elapsed=0;stepIndex=0;}
 tutorialPlay.textContent='Ⅱ';showStep(stepIndex);speakTutorial(steps[stepIndex][3]);
 tutorialTimer=setInterval(()=>{elapsed+=1;const next=Math.min(steps.length-1,Math.floor(elapsed/5));if(next!==stepIndex){stepIndex=next;showStep(stepIndex);speakTutorial(steps[stepIndex][3]);}document.getElementById('tutorialTime').textContent='00:'+String(Math.min(30,elapsed)).padStart(2,'0');if(elapsed>=30){stopTutorial();}},1000);
});
showStep(0);
