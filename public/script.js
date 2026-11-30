const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));
async function request(url) {
  const response = await fetch(url);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Erro HTTP ${response.status}`);
  return body;
}
function listFrom(payload, keys) {
  if (Array.isArray(payload)) return payload;
  for (const key of keys) if (Array.isArray(payload?.[key])) return payload[key];
  if (Array.isArray(payload?.data)) return listFrom(payload.data, keys);
  return [];
}
function teamName(row) {
  return row?.time?.nome || row?.team?.name || row?.nome || row?.name || "Clube";
}
function normTable(payload) {
  return listFrom(payload?.data ?? payload, ["classificacao","tabela","table","standings"]);
}
function normMatches(payload) {
  return listFrom(payload?.data ?? payload, ["partidas","matches","jogos"]);
}
function score(match) {
  const home = match?.placar?.mandante ?? match?.score?.home ?? match?.gols_mandante ?? match?.home_score;
  const away = match?.placar?.visitante ?? match?.score?.away ?? match?.gols_visitante ?? match?.away_score;
  return `${home ?? "–"} : ${away ?? "–"}`;
}
function statusLabel(match) {
  const status = String(match?.status || match?.situacao || match?.status_partida || "").toLowerCase();
  if (["live","ao vivo","in_progress","em andamento"].some(s => status.includes(s))) return "● AO VIVO";
  if (["finished","encerrado","finalizado"].some(s => status.includes(s))) return "ENCERRADO";
  const date = match?.data_hora || match?.kickoff_at || match?.data || match?.horario;
  return date ? new Date(date).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}) : "AGENDADO";
}
async function loadStatus() {
  try {
    const status = await request("/api/status");
    if (status.configured) {
      $("connection").className = "connection ok";
      $("connection").innerHTML = "<i></i> API conectada";
    } else {
      $("connection").innerHTML = "<i></i> Chave pendente";
    }
  } catch {}
}
async function loadTable() {
  const payload = await request("/api/standings");
  const rows = normTable(payload);
  if (!rows.length) throw new Error("A API respondeu, mas não encontrei as linhas da classificação.");
  rows.sort((a,b) => Number(a.posicao ?? a.position ?? a.rank ?? 99) - Number(b.posicao ?? b.position ?? b.rank ?? 99));
  $("table").innerHTML = rows.map((row,index) => {
    const name = teamName(row);
    const vasco = /vasco/i.test(name);
    const position = row.posicao ?? row.position ?? row.rank ?? index+1;
    const points = row.pontos ?? row.points ?? 0;
    const played = row.jogos ?? row.played ?? row.matches ?? 0;
    const wins = row.vitorias ?? row.won ?? row.wins ?? 0;
    const draws = row.empates ?? row.drawn ?? row.draws ?? 0;
    const losses = row.derrotas ?? row.lost ?? row.losses ?? 0;
    const gd = row.saldo ?? row.goal_difference ?? row.goalsDiff ?? 0;
    return `<tr class="${vasco?"vasco":""}"><td>${esc(position)}</td><td class="club">${esc(name)}</td><td class="num">${esc(points)}</td><td class="num">${esc(played)}</td><td class="num">${esc(wins)}</td><td class="num">${esc(draws)}</td><td class="num">${esc(losses)}</td><td class="num">${esc(gd)}</td></tr>`;
  }).join("");
  const v = rows.find(row => /vasco/i.test(teamName(row)));
  if (v) {
    const position = Number(v.posicao ?? v.position ?? v.rank);
    const points = Number(v.pontos ?? v.points ?? 0);
    const wins = v.vitorias ?? v.won ?? v.wins ?? 0;
    const draws = v.empates ?? v.drawn ?? v.draws ?? 0;
    const losses = v.derrotas ?? v.lost ?? v.losses ?? 0;
    $("position").textContent = `${position || "—"}º`;
    $("points").textContent = points;
    $("record").textContent = `${wins} V • ${draws} E • ${losses} D`;
    const g7 = rows.find(row => Number(row.posicao ?? row.position ?? row.rank) === 7);
    const target = Number(g7?.pontos ?? g7?.points);
    $("distance").textContent = Number.isFinite(target) ? `${Math.max(0,target-points)} pts` : "—";
  }
}
function renderMatches(matches, target) {
  if (!matches.length) {
    target.innerHTML = '<div class="loading">Nenhuma partida encontrada para hoje.</div>';
    return;
  }
  target.innerHTML = matches.map(match => {
    const home = match?.mandante?.nome || match?.home_team?.name || match?.time_casa?.nome || "Mandante";
    const away = match?.visitante?.nome || match?.away_team?.name || match?.time_fora?.nome || "Visitante";
    const date = match?.data_hora || match?.kickoff_at || match?.data || match?.horario;
    const dateText = date ? new Date(date).toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"}) : "Hoje";
    const state = statusLabel(match);
    const stadium = match?.estadio?.nome || match?.venue?.name || "Brasileirão Série A";
    return `<article class="match"><div class="match-top"><span>${esc(match?.rodada ? "RODADA "+match.rodada : dateText)}</span><span class="${state.includes("AO VIVO")?"live":""}">${esc(state)}</span></div><div class="teams"><span>${esc(home)}</span><span class="score">${esc(score(match))}</span><span class="away">${esc(away)}</span></div><div class="match-state">${esc(stadium)}</div></article>`;
  }).join("");
}
async function loadResults() {
  const payload = await request("/api/fixtures");
  const matches = normMatches(payload);
  renderMatches(matches, $("results"));
  $("results-date").textContent = "Consulta atualizada: "+new Date().toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
}
async function loadMatches() {
  const payload = await request("/api/fixtures");
  const matches = normMatches(payload);
  renderMatches(matches, $("matches"));
  $("match-date").textContent = "Última consulta: "+new Date().toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
}
async function refresh() {
  $("refresh").disabled = true;
  $("refresh").textContent = "Atualizando…";
  $("notice").className = "notice";
  try {
    await loadStatus();
    await Promise.all([loadTable(),loadMatches(),loadResults()]);
    $("notice").className = "notice success";
    $("notice").textContent = "Dados carregados. A frequência de atualização também depende da API.";
  } catch(error) {
    $("notice").className = "notice error";
    $("notice").textContent = error.message;
  } finally {
    $("refresh").disabled = false;
    $("refresh").textContent = "↻ Atualizar";
  }
}
$("refresh").addEventListener("click", refresh);
$("results-refresh").addEventListener("click", async () => {
  const button = $("results-refresh"); button.disabled = true; button.textContent = "Atualizando…";
  try { await loadResults(); } catch (error) { $("results").innerHTML = `<div class="loading">${esc(error.message)}</div>`; }
  finally { button.disabled = false; button.textContent = "↻ Atualizar"; }
});
document.querySelectorAll(".site-tab").forEach(button => button.addEventListener("click", () => {
  document.querySelectorAll(".site-tab").forEach(tab => tab.classList.toggle("active", tab === button));
  document.querySelectorAll(".tab-view").forEach(view => view.classList.toggle("active", view.id === button.dataset.view));
  if (button.dataset.view === "results-view") loadResults().catch(error => { $("results").innerHTML = `<div class="loading">${esc(error.message)}</div>`; });
  if (button.dataset.view === "table-view") loadTable().catch(error => { $("table").innerHTML = `<tr><td colspan="8" class="loading">${esc(error.message)}</td></tr>`; });
}));
refresh();
setInterval(() => { loadMatches().catch(()=>{}); loadResults().catch(()=>{}); }, 60000);
setInterval(() => loadTable().catch(()=>{}), 300000);

function scenarioRows(payload) {
  const tablePayload = payload?.table?.data ?? payload?.table ?? {};
  let rows = listFrom(tablePayload, ["classificacao", "tabela", "table", "standings"]);
  rows = rows.map((row, i) => ({
    raw: row,
    name: teamName(row),
    pos: Number(row.posicao ?? row.position ?? row.rank ?? i + 1),
    pts: Number(row.pontos ?? row.points ?? 0),
    wins: Number(row.vitorias ?? row.won ?? row.wins ?? 0),
    draws: Number(row.empates ?? row.drawn ?? row.draws ?? 0),
    losses: Number(row.derrotas ?? row.lost ?? row.losses ?? 0),
    gf: Number(row.gols_pro ?? row.goals_for ?? row.goalsFor ?? 0),
    ga: Number(row.gols_contra ?? row.goals_against ?? row.goalsAgainst ?? 0),
    gd: Number(row.saldo ?? row.goal_difference ?? row.goalsDiff ?? 0),
    id: String(row.time?.id ?? row.team?.id ?? row.id ?? row.time_id ?? "")
  }));
  rows.sort((a,b)=>a.pos-b.pos);
  return rows;
}
function scenarioMatches(payload) {
  const raw = payload?.matches?.data ?? payload?.matches ?? {};
  return listFrom(raw, ["partidas", "matches", "jogos"]);
}
function matchTeams(m) {
  return {
    homeName: m?.mandante?.nome || m?.time_mandante?.nome || m?.home_team?.name || m?.time_casa?.nome || "Mandante",
    awayName: m?.visitante?.nome || m?.time_visitante?.nome || m?.away_team?.name || m?.time_fora?.nome || "Visitante",
    homeId: String(m?.mandante?.id ?? m?.time_mandante?.id ?? m?.home_team?.id ?? m?.time_casa?.id ?? ""),
    awayId: String(m?.visitante?.id ?? m?.time_visitante?.id ?? m?.away_team?.id ?? m?.time_fora?.id ?? "")
  };
}
function matchIsFinished(m) {
  const state = String(m?.status || m?.situacao || m?.status_partida || "").toLowerCase();
  return ["finished","encerrado","finalizado","ft","concluido","concluído","cancelled","cancelado"].some(x=>state.includes(x));
}
function matchDate(m) {
  return m?.data_hora_realizacao || m?.data_hora || m?.kickoff_at || m?.data || m?.horario;
}
function matchRound(m) {
  return m?.rodada_numero ?? m?.rodada ?? m?.round ?? m?.fase?.nome ?? m?.round_name;
}
function renderScenarios(payload) {
  const rows = scenarioRows(payload);
  const calendar = scenarioMatches(payload).slice().sort((a,b)=>
    new Date(matchDate(a)||0).getTime()-new Date(matchDate(b)||0).getTime());
  const unfinished = calendar.filter(m=>!matchIsFinished(m));
  if(!rows.length) throw new Error("Classificação indisponível na API.");
  const vasc=rows.find(r=>/vasco/i.test(r.name));
  if(!vasc) throw new Error("Vasco não apareceu na classificação.");
  if(!unfinished.length) {
    $("scenario-summary").textContent="Não há partidas pendentes na temporada retornadas pela API.";
    $("scenarios").innerHTML='<div class="loading">Aguardando próximos jogos.</div>';
    $("scenario-date").textContent="";
    return;
  }

  // Próxima rodada: usa a rodada do primeiro jogo pendente, sem pedir ao visitante
  // para escolher placares ou times.
  const first=unfinished[0], round=matchRound(first), firstTime=new Date(matchDate(first)||0).getTime();
  const roundMatches=unfinished.filter(m=>{
    const r=matchRound(m);
    if(round!=null&&r!=null) return String(r)===String(round);
    return Math.abs(new Date(matchDate(m)||0).getTime()-firstTime)<72*60*60*1000;
  });
  const vpos=vasc.pos;
  const near=rows.filter(r=>Math.abs(r.pos-vpos)<=4);
  const candidates=[...near];
  if(!candidates.some(r=>/vasco/i.test(r.name))) candidates.push(vasc);

  const matches=[];
  for(const m of roundMatches) {
    const t=matchTeams(m);
    if(candidates.some(c=>c.name.toLowerCase()===t.homeName.toLowerCase()||c.id&&c.id===t.homeId) ||
       candidates.some(c=>c.name.toLowerCase()===t.awayName.toLowerCase()||c.id&&c.id===t.awayId)) matches.push({m,t});
  }
  // Prioriza confronto do Vasco e mantém até quatro jogos decisivos próximos.
  matches.sort((a,b)=>(/vasco/i.test(a.t.homeName+a.t.awayName)?-1:0)-(/vasco/i.test(b.t.homeName+b.t.awayName)?-1:0));
  const vars=matches.slice(0,4);
  if(!vars.length) throw new Error("Não encontrei os confrontos da próxima rodada na API.");
  const indexFor=(name,id)=>rows.findIndex(r=>(id&&r.id===id)||r.name.toLowerCase()===String(name).toLowerCase());
  const total=3**vars.length, scenarios=[];
  for(let n=0;n<total;n++){
    let x=n; const outcomes=[];
    for(let i=0;i<vars.length;i++){outcomes.push(x%3);x=Math.floor(x/3);}
    const proj=rows.map(r=>({...r,pp:r.pts,pw:r.wins,pgf:r.gf,pga:r.ga}));
    vars.forEach(({t},i)=>{
      const h=proj[indexFor(t.homeName,t.homeId)],a=proj[indexFor(t.awayName,t.awayId)];
      if(!h||!a)return;
      if(outcomes[i]===0){h.pp+=3;h.pw++;h.pgf++;a.pga++;}
      else if(outcomes[i]===1){h.pp++;a.pp++;h.pgf++;h.pga++;a.pgf++;a.pga++;}
      else{a.pp+=3;a.pw++;a.pgf++;h.pga++;}
    });
    proj.sort((a,b)=>b.pp-a.pp||b.pw-a.pw||(b.pgf-b.pga)-(a.pgf-a.pga)||b.pgf-a.pgf||a.pos-b.pos);
    scenarios.push({outcomes,seventh:proj[6],eighth:proj[7],vascoPos:proj.findIndex(r=>/vasco/i.test(r.name))+1});
  }
  const headers=vars.map(({t})=>`<th><div class="matrix-fixture">${esc(t.homeName)}<small> x ${esc(t.awayName)}</small></div></th>`).join("");
  const cell=(outcome,t)=>{
    const isHomeV=/vasco/i.test(t.homeName),isAwayV=/vasco/i.test(t.awayName);
    let label,cls;
    if(outcome===1){label="Empata";cls="matrix-draw";}
    else if(outcome===0){label=isHomeV?"Vence":"Não vence";cls=isHomeV?"matrix-win":"matrix-no";}
    else{label=isAwayV?"Vence":"Não vence";cls=isAwayV?"matrix-win":"matrix-no";}
    return `<td><span class="matrix-result ${cls}">${label}</span></td>`;
  };
  const body=scenarios.map(s=>{
    const results=s.outcomes.map((o,i)=>cell(o,vars[i].t)).join("");
    const safeTeam=r=>r?`<td class="matrix-team">${esc(r.name)}</td>`:'<td class="matrix-team">—</td>';
    return `<tr>${results}${safeTeam(s.seventh)}${safeTeam(s.eighth)}</tr>`;
  }).join("");
  $("scenario-summary").innerHTML=`<strong>${scenarios.length} cenários automáticos</strong> · Rodada ${esc(round??"seguinte")} · Projeção recalculada conforme os jogos e a classificação`;
  $("scenarios").innerHTML=`<table class="scenario-table photo-matrix"><thead><tr>${headers}<th class="matrix-rank">7º<br><small>pré-Libertadores</small></th><th class="matrix-rank second">8º<br><small>se virar G8</small></th></tr></thead><tbody>${body}</tbody></table>`;
  $("scenario-date").textContent="Atualizado automaticamente: "+new Date().toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
}
async function loadScenarios() {
  const payload=await request("/api/scenarios");
  renderScenarios(payload);
}
const scenarioButton=$("scenarios-refresh");
if(scenarioButton) scenarioButton.addEventListener("click",async()=>{
  scenarioButton.disabled=true;scenarioButton.textContent="Atualizando…";
  try{await loadScenarios();}catch(e){$("scenarios").innerHTML=`<div class="loading">${esc(e.message)}</div>`;}
  finally{scenarioButton.disabled=false;scenarioButton.textContent="↻ Atualizar";}
});
const scenarioTab=document.querySelector('[data-view="scenarios-view"]');
if(scenarioTab)scenarioTab.addEventListener("click",()=>loadScenarios().catch(e=>{$("scenarios").innerHTML=`<div class="loading">${esc(e.message)}</div>`;}));
setInterval(()=>{if(document.getElementById("scenarios-view")?.classList.contains("active"))loadScenarios().catch(()=>{});},300000);
