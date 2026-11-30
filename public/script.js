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
