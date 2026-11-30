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
function futureMatch(m) {
  const state = String(m?.status || m?.situacao || m?.status_partida || "").toLowerCase();
  const done = ["finished", "encerrado", "finalizado", "cancelled", "cancelado"].some(x=>state.includes(x));
  const date = m?.data_hora_realizacao || m?.data_hora || m?.kickoff_at || m?.data || m?.horario;
  return !done && date && new Date(date).getTime() > Date.now();
}
function renderScenarios(payload) {
  const rows = scenarioRows(payload);
  const allMatches = scenarioMatches(payload).filter(futureMatch).sort((a,b)=>{
    const da = new Date(a.data_hora_realizacao || a.data_hora || a.kickoff_at || a.data || a.horario).getTime();
    const db = new Date(b.data_hora_realizacao || b.data_hora || b.kickoff_at || b.data || b.horario).getTime();
    return da-db;
  });
  if (!rows.length) throw new Error("Não consegui ler a classificação retornada pela API.");
  const vascoIndex = rows.findIndex(r=>/vasco/i.test(r.name));
  if (vascoIndex < 0) throw new Error("Vasco não apareceu na classificação da API.");
  if (!allMatches.length) {
    $("scenario-summary").textContent = "Não há jogos futuros na temporada retornados pela API. Assim que houver partidas agendadas, os cenários serão montados aqui.";
    $("scenarios").innerHTML = '<div class="loading">Sem partidas futuras para simular.</div>';
    $("scenario-date").textContent = "Consulta: "+new Date().toLocaleString("pt-BR");
    return;
  }
  const first = allMatches[0];
  const round = first.rodada_numero ?? first.rodada ?? first.round ?? first.fase?.nome ?? first.round_name;
  const firstDate = new Date(first.data_hora_realizacao || first.data_hora || first.kickoff_at || first.data || first.horario).getTime();
  const nextRound = allMatches.filter(m=>{
    const r = m.rodada_numero ?? m.rodada ?? m.round ?? m.fase?.nome ?? m.round_name;
    if (round != null && r != null) return String(r)===String(round);
    const d = new Date(m.data_hora_realizacao || m.data_hora || m.kickoff_at || m.data || m.horario).getTime();
    return Math.abs(d-firstDate) <= 5*24*60*60*1000;
  });
  const near = rows.filter(r=>r.pos>=Math.max(1,rows[vascoIndex].pos-3) && r.pos<=rows[vascoIndex].pos+3);
  let candidates = near.sort((a,b)=>Math.abs(a.pos-rows[vascoIndex].pos)-Math.abs(b.pos-rows[vascoIndex].pos)).slice(0,4);
  if (!candidates.some(r=>/vasco/i.test(r.name))) candidates[candidates.length-1]=rows[vascoIndex];
  candidates.sort((a,b)=>a.pos-b.pos);
  const candidateIds = new Set(candidates.map(c=>c.id).filter(Boolean));
  const candidateNames = new Set(candidates.map(c=>c.name.toLowerCase()));
  const teamMatch = new Map();
  for (const m of nextRound) {
    const t=matchTeams(m);
    const home = candidateIds.has(t.homeId) || candidateNames.has(t.homeName.toLowerCase());
    const away = candidateIds.has(t.awayId) || candidateNames.has(t.awayName.toLowerCase());
    if (home) teamMatch.set(t.homeId || t.homeName.toLowerCase(), {m, side:"home", t});
    if (away) teamMatch.set(t.awayId || t.awayName.toLowerCase(), {m, side:"away", t});
  }
  const vars=[];
  for (const c of candidates) {
    const key = c.id || c.name.toLowerCase();
    const found = teamMatch.get(key) || [...teamMatch.values()].find(v=>v.side==="home"?v.t.homeName.toLowerCase()===c.name.toLowerCase():v.t.awayName.toLowerCase()===c.name.toLowerCase());
    if (found && !vars.some(v=>v.m===found.m)) vars.push({m:found.m, t:found.t});
  }
  if (!vars.length) throw new Error("Não encontrei os próximos jogos dos clubes próximos ao Vasco. Confira se a API fornece o calendário da temporada.");
  const clubById = new Map();
  for (const c of rows) { if(c.id) clubById.set(c.id,c); clubById.set(c.name.toLowerCase(),c); }
  const matchVariableFor = new Map();
  vars.forEach((v,i)=>{
    const t=v.t;
    const h=clubById.get(t.homeId)||clubById.get(t.homeName.toLowerCase());
    const a=clubById.get(t.awayId)||clubById.get(t.awayName.toLowerCase());
    if(h) matchVariableFor.set(h,i); if(a) matchVariableFor.set(a,i);
  });
  const total=3**vars.length;
  if(total>1000) throw new Error("Muitos confrontos simultâneos para montar uma matriz legível.");
  const scenarios=[];
  for(let n=0;n<total;n++){
    let value=n; const outcomes=[];
    for(let i=0;i<vars.length;i++){outcomes.push(value%3);value=Math.floor(value/3);}
    const projected=rows.map(r=>({...r, projectedPts:r.pts, projectedWins:r.wins, projectedGf:r.gf, projectedGa:r.ga}));
    const byId=new Map(); projected.forEach(r=>{if(r.id)byId.set(r.id,r);byId.set(r.name.toLowerCase(),r);});
    vars.forEach((v,i)=>{
      const t=v.t, outcome=outcomes[i];
      const home=byId.get(t.homeId)||byId.get(t.homeName.toLowerCase());
      const away=byId.get(t.awayId)||byId.get(t.awayName.toLowerCase());
      if(!home||!away)return;
      if(outcome===0){home.projectedPts+=3;home.projectedWins++;home.projectedGf++;away.projectedGa++;}
      else if(outcome===1){home.projectedPts++;away.projectedPts++;home.draws++;away.draws++;home.projectedGf++;home.projectedGa++;away.projectedGf++;away.projectedGa++;}
      else {away.projectedPts+=3;away.projectedWins++;away.projectedGf++;home.projectedGa++;}
    });
    projected.sort((a,b)=>b.projectedPts-a.projectedPts||b.projectedWins-a.projectedWins||(b.projectedGf-b.projectedGa)-(a.projectedGf-a.projectedGa)||b.projectedGf-a.projectedGf||a.pos-b.pos);
    const seventh=projected[6], eighth=projected[7];
    scenarios.push({outcomes,seventh,eighth,vasco:projected.find(r=>/vasco/i.test(r.name)),projected});
  }
  const clubHeaders=vars.map(v=>{
    const t=v.t; const isV=/vasco/i.test(t.homeName)||/vasco/i.test(t.awayName);
    return `<th class="${isV?"scenario-vasco":""}">${esc(t.homeName)}<br><span> x </span>${esc(t.awayName)}</th>`;
  }).join("");
  const body=scenarios.map(s=>{
    const cells=s.outcomes.map((o,i)=>{
      const v=vars[i],t=v.t;
      const isHomeV=o===0, isDraw=o===1;
      const resultLabel=isDraw?"Empata":(isHomeV?"Vence mandante":"Vence visitante");
      const homeV=/vasco/i.test(t.homeName), awayV=/vasco/i.test(t.awayName);
      const cls=isDraw?"draw":((o===0&&homeV)||(o===2&&awayV)?"win":"lose");
      return `<td><span class="scenario-result ${cls}">${esc(resultLabel)}</span></td>`;
    }).join("");
    const pos=s.vasco? s.projected.findIndex(r=>/vasco/i.test(r.name))+1:"—";
    return `<tr class="${pos<=7?"scenario-in":"scenario-out"}">${cells}<td class="scenario-team">${esc(s.seventh?.name||"—")}</td><td class="scenario-team">${esc(s.eighth?.name||"—")}</td><td class="scenario-position">${pos?pos+"º":"—"}</td></tr>`;
  }).join("");
  $("scenario-summary").innerHTML=`<strong>${scenarios.length} combinações</strong> para os jogos da rodada ${esc(round??"seguinte")} • <span>Vasco pode aparecer entre ${Math.min(...scenarios.map(s=>s.vasco? s.projected.findIndex(r=>/vasco/i.test(r.name))+1:20))}º e ${Math.max(...scenarios.map(s=>s.vasco? s.projected.findIndex(r=>/vasco/i.test(r.name))+1:1))}º nesta projeção</span>`;
  $("scenarios").innerHTML=`<table class="scenario-table"><thead><tr>${clubHeaders}<th>7º lugar</th><th>8º lugar</th><th>Vasco</th></tr></thead><tbody>${body}</tbody></table>`;
  $("scenario-date").textContent="Matriz recalculada: "+new Date().toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+". Dados atualizados conforme a API.";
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
