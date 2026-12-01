const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));
async function request(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let response;
  try { response = await fetch(url, { signal: controller.signal }); }
  catch (error) {
    if (error.name === "AbortError") throw new Error("A consulta demorou demais. Tente novamente mais tarde.");
    throw new Error("Não foi possível conectar ao servidor.");
  } finally { clearTimeout(timeout); }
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
  try {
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
  } catch (error) {
    $("table").innerHTML = `<tr><td colspan="8" class="loading">${esc(error.message)} — clique em Atualizar para tentar de novo.</td></tr>`;
    throw error;
  }
}
async function loadMatches() {
  try {
  const payload = await request("/api/fixtures");
  const matches = normMatches(payload);
  if (!matches.length) {
    $("matches").innerHTML = '<div class="loading">Nenhum jogo encontrado para hoje.</div>';
  } else {
    $("matches").innerHTML = matches.map(match => {
      const home = match?.mandante?.nome || match?.home_team?.name || match?.time_casa?.nome || "Mandante";
      const away = match?.visitante?.nome || match?.away_team?.name || match?.time_fora?.nome || "Visitante";
      const date = match?.data_hora || match?.kickoff_at || match?.data || match?.horario;
      const dateText = date ? new Date(date).toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"}) : "Hoje";
      const state = statusLabel(match);
      return `<article class="match"><div class="match-top"><span>${esc(match?.rodada ? "RODADA "+match.rodada : dateText)}</span><span class="${state.includes("AO VIVO")?"live":""}">${esc(state)}</span></div><div class="teams"><span>${esc(home)}</span><span class="score">${esc(score(match))}</span><span class="away">${esc(away)}</span></div><div class="match-state">${esc(match?.estadio?.nome || match?.venue?.name || "Brasileirão Série A")}</div></article>`;
    }).join("");
  }
  $("match-date").textContent = "Última consulta: "+new Date().toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
  } catch (error) {
    $("matches").innerHTML = `<div class="loading">${esc(error.message)} — clique em Atualizar para tentar de novo.</div>`;
    throw error;
  }
}
async function refresh() {
  $("refresh").disabled = true;
  $("refresh").textContent = "Atualizando…";
  $("notice").className = "notice";
  try {
    await loadStatus();
    const results = await Promise.allSettled([loadTable(),loadMatches()]);
    const failed = results.filter(result => result.status === "rejected");
    if (failed.length) throw failed[0].reason;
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
refresh();
// Atualizações automáticas mais espaçadas para respeitar a cota do provedor.
setInterval(() => loadMatches().catch(() => {}), 5 * 60 * 1000);
setInterval(() => loadTable().catch(() => {}), 10 * 60 * 1000);
