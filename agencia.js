import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithRedirect, GoogleAuthProvider, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, deleteUser, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, deleteDoc, getDoc, getDocs, setDoc, updateDoc, onSnapshot, query, where, arrayUnion, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getMessaging, getToken, isSupported, onMessage } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js";

const app = initializeApp(window.FIREBASE_CONFIG);
const auth = getAuth(app);
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dataBR = (iso) => iso ? String(iso).split('-').reverse().join('/') : '';
const dataDe = (ts) => (ts && ts.toDate) ? ts.toDate() : (ts instanceof Date ? ts : null);
const soNumeros = (t) => String(t || '').replace(/\D/g, '');
const diasDaLoja = (l) => Array.isArray(l.diasVisita) ? l.diasVisita : (typeof l.diaVisita === 'number' ? [l.diaVisita] : []);
const norm = (t) => String(t || '').trim().toLowerCase();
const celulaSegura = (v) => { const s = String(v ?? ''); return /^[=+\-@]/.test(s) ? "'" + s : s; };
const ufOptions = (sel) => UFS.map(u => `<option value="${u}" ${u === sel ? 'selected' : ''}>${u}</option>`).join('');

// ---------- escolha de perfil: promotor ou agência (antes do login) ----------
const URL_PERFIL = { promotor: 'https://promotor-ajudante.vercel.app', agencia: 'https://agencia-ajudante.vercel.app' };
function fecharEscolhaPerfil() { const o = document.getElementById('escolha-perfil'); if (o) { o.classList.add('hidden'); o.classList.remove('flex'); } }
function mostrarEscolhaPerfil() { const o = document.getElementById('escolha-perfil'); if (o) { o.classList.remove('hidden'); o.classList.add('flex'); } }
function escolherPerfil(perfil) {
  if (perfil === 'agencia') { localStorage.setItem('perfil_escolhido', 'agencia'); fecharEscolhaPerfil(); }
  else location.href = URL_PERFIL.promotor + '/?perfil=promotor';
}
function iniciarEscolhaPerfil() {
  if (new URLSearchParams(location.search).get('perfil') === 'agencia') {
    localStorage.setItem('perfil_escolhido', 'agencia');
    history.replaceState(null, '', location.pathname);
  }
  document.querySelectorAll('[data-escolha]').forEach(b => b.addEventListener('click', () => escolherPerfil(b.dataset.escolha)));
  if (!localStorage.getItem('perfil_escolhido')) mostrarEscolhaPerfil();
}
iniciarEscolhaPerfil();

// ---------- agenda do relatório semanal (dia e horário escolhidos pela agência) ----------
const DIAS_AGENDA = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const relatorioAgenda = () => (perfil && perfil.relatorioAgenda) || { dia: 1, hora: '08:00' };
function momentoAgenda(dataBase, ag) {
  const [h, m] = String(ag.hora || '08:00').split(':').map(Number);
  const d = new Date(dataBase); d.setHours(h, m, 0, 0);
  return d;
}
// Última vez que o relatório foi liberado (null = ainda não liberado)
function ultimaLiberacao(ag = relatorioAgenda()) {
  const agora = new Date();
  for (let k = 0; k <= 7; k++) {
    const d = new Date(agora); d.setDate(agora.getDate() - k);
    if (d.getDay() === Number(ag.dia)) { const m = momentoAgenda(d, ag); if (m <= agora) return m; }
  }
  return null;
}
// Próxima liberação a partir de agora
function proximaLiberacao(ag = relatorioAgenda()) {
  const agora = new Date();
  for (let k = 0; k <= 7; k++) {
    const d = new Date(agora); d.setDate(agora.getDate() + k);
    if (d.getDay() === Number(ag.dia)) { const m = momentoAgenda(d, ag); if (m > agora) return m; }
  }
  return null;
}
const fmtQuando = (dt) => dt ? dt.toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';

async function salvarAgenda(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const ag = { dia: Number(f.get('dia')), hora: String(f.get('hora') || '08:00') };
  try {
    await updateDoc(doc(db, 'agencias', user.uid), { relatorioAgenda: ag });
    perfil.relatorioAgenda = ag;
    telaConfig('relatorios');
    alert('Dia e horário salvos.');
  } catch (err) { console.error(err); alert('Não foi possível salvar. Verifique a internet e tente de novo.'); }
}

// ---------- downloads: relatório semanal, planilha e informativos (sem e-mail) ----------
function baixarArquivo(nome, conteudo, tipo) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const link = document.createElement('a');
  link.href = url; link.download = nome;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function dadosDaEquipe() {
  const out = [];
  for (const p of promotores) {
    try {
      delete cache[p.uid];
      const d = await dadosFiltrados(p.uid);
      out.push({ p, d, nome: p.apelido || p.nome || 'Promotor' });
    } catch (e) { console.error(e); out.push({ p, d: null, nome: p.apelido || p.nome || 'Promotor' }); }
  }
  return out;
}

async function baixarRelatorioSemanal() { return baixarRelatorioEquipe(7); }
async function baixarRelatorioMensal() { return baixarRelatorioMensalPDF(); }
// Relatório mensal em PDF de verdade (mesmo conteúdo do HTML): gerado no app com jsPDF.
// Se a biblioteca não carregou (sem internet), baixa em HTML como antes.
async function baixarRelatorioMensalPDF() {
  if (!(window.jspdf && window.jspdf.jsPDF)) return baixarRelatorioEquipe(30);
  try {
    const n = 30;
    const hoje = isoLocal(new Date()), ini = isoLocal(new Date(Date.now() - (n - 1) * 86400000));
    const dentro = (iso) => !!iso && iso >= ini && iso <= hoje;
    const equipe = await dadosDaEquipe();
    const linhas = [];
    equipe.filter(e => e.d).forEach(({ d, nome, p }) => {
      const sem = resumoDias(d, n);
      const previstas = sem.reduce((t, s) => t + s.previstas, 0), feitas = sem.reduce((t, s) => t + s.feitas, 0);
      const semVisita = d.visitas.filter(v => dentro(v.data) && v.semVisita && !v.adiadaPara);
      const adiadas = d.visitas.filter(v => dentro(v.data) && v.adiadaPara).length;
      const chk = d.visitas.filter(v => dentro(v.data) && Array.isArray(v.checklist));
      const chkF = chk.reduce((t, v) => t + v.checklist.length, 0), chkT = chk.reduce((t, v) => t + (v.checklistTotal || v.checklist.length), 0);
      const porMarca = {};
      d.vencidos.filter(v => dentro(v.dataRetirada)).forEach(v => { const m = String(v.marcaNome || v.marca || 'Sem marca'); porMarca[m] = (porMarca[m] || 0) + (Number(v.qtd) || 0); });
      const marcas = (p.marcas || []).join(' · ') || 'Todas';
      const retirado = Object.entries(porMarca).map(([m, q]) => `${m}: ${q} un.`).join('\n') || '—';
      const motivos = semVisita.sort((x, y) => y.data.localeCompare(x.data)).map(v => `${dataBR(v.data)} · ${v.lojaNome || 'Loja'}: ${v.motivo || 'sem motivo informado'}`).join('\n');
      linhas.push([`${nome}\n${marcas}`, `${feitas} / ${previstas}`, String(semVisita.length), String(adiadas), chk.length ? `${chkF} / ${chkT}` : '—', retirado]);
      if (motivos) linhas.push([{ content: motivos, colSpan: 6, styles: { fontSize: 8, textColor: [107, 114, 128] } }]);
    });
    if (!linhas.length) linhas.push([{ content: 'Nenhum promotor vinculado.', colSpan: 6 }]);
    const porDia = [0, 0, 0, 0, 0, 0, 0];
    const nomesDia = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
    equipe.filter(e => e.d).forEach(({ d }) => {
      const vistos = new Set();
      d.visitas.filter(v => dentro(v.data) && !v.semVisita && !v.extra && !v.adiadaPara).forEach(v => {
        const chave = v.data + '|' + v.lojaId;
        if (vistos.has(chave)) return; vistos.add(chave);
        porDia[new Date(v.data + 'T12:00:00').getDay()]++;
      });
    });
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(180, 83, 9);
    doc.text('Relatório mensal da equipe', 40, 40);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(85, 85, 85);
    doc.text(`${(perfil && perfil.nome) || 'Agência'} · ${dataBR(ini)} a ${dataBR(hoje)} · gerado em ${new Date().toLocaleString('pt-BR')}`, 40, 58);
    doc.autoTable({
      startY: 72,
      head: [['Promotor e marcas', 'Visitas', 'Sem visita', 'Adiadas', 'Checklist', 'Retirado por marca']],
      body: linhas,
      styles: { fontSize: 10, cellPadding: 5, valign: 'top' },
      headStyles: { fillColor: [245, 158, 11], textColor: [17, 17, 17], fontSize: 10 },
      columnStyles: { 0: { cellWidth: 130 }, 1: { halign: 'center', cellWidth: 50 }, 2: { halign: 'center', cellWidth: 55 }, 3: { halign: 'center', cellWidth: 50 }, 4: { halign: 'center', cellWidth: 55 }, 5: { cellWidth: 174 } },
      margin: { left: 40, right: 40 },
    });
    const yDias = doc.lastAutoTable.finalY + 28;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(180, 83, 9);
    doc.text('Lojas atendidas por dia da semana', 40, yDias);
    doc.autoTable({
      startY: yDias + 10,
      head: [nomesDia],
      body: [porDia.map(String)],
      styles: { fontSize: 10, cellPadding: 5, halign: 'center' },
      headStyles: { fillColor: [245, 158, 11], textColor: [17, 17, 17], fontSize: 10 },
      margin: { left: 40, right: 40 },
    });
    doc.save(`Relatorio mensal ${hoje}.pdf`);
  } catch (e) {
    console.error(e);
    await baixarRelatorioEquipe(30);
    alert('Não consegui gerar o PDF. Baixei o relatório em HTML.');
  }
}
async function baixarRelatorioEquipe(n) {
  if (n === 7 && !ultimaLiberacao()) return alert('O relatório semanal ainda não está disponível. Próxima liberação: ' + fmtQuando(proximaLiberacao()));
  const hoje = isoLocal(new Date()), ini = isoLocal(new Date(Date.now() - (n - 1) * 86400000));
  const dentro = (iso) => !!iso && iso >= ini && iso <= hoje;
  const equipe = await dadosDaEquipe();
  const blocos = equipe.filter(e => e.d).map(({ d, nome, p }) => {
    const sem = resumoDias(d, n);
    const previstas = sem.reduce((t, s) => t + s.previstas, 0), feitas = sem.reduce((t, s) => t + s.feitas, 0);
    const semVisita = d.visitas.filter(v => dentro(v.data) && v.semVisita && !v.adiadaPara);
    const adiadas = d.visitas.filter(v => dentro(v.data) && v.adiadaPara).length;
    const chk = d.visitas.filter(v => dentro(v.data) && Array.isArray(v.checklist));
    const chkF = chk.reduce((t, v) => t + v.checklist.length, 0), chkT = chk.reduce((t, v) => t + (v.checklistTotal || v.checklist.length), 0);
    const porMarca = {};
    d.vencidos.filter(v => dentro(v.dataRetirada)).forEach(v => { const m = String(v.marcaNome || v.marca || 'Sem marca'); porMarca[m] = (porMarca[m] || 0) + (Number(v.qtd) || 0); });
    const marcas = (p.marcas || []).join(' · ') || 'Todas';
    const motivos = semVisita.sort((x, y) => y.data.localeCompare(x.data)).map(v => `<li>${dataBR(v.data)} · <b>${esc(v.lojaNome || 'Loja')}</b>: ${esc(v.motivo || 'sem motivo informado')}</li>`).join('');
    const marcasHtml = Object.entries(porMarca).map(([m, q]) => `${esc(m)}: ${q} un.`).join('<br>') || '—';
    return `<tr><td><b>${esc(nome)}</b><br><span class="sub">${esc(marcas)}</span></td>
      <td class="c">${feitas} / ${previstas}</td><td class="c">${semVisita.length}</td><td class="c">${adiadas}</td><td class="c">${chk.length ? chkF + ' / ' + chkT : '—'}</td><td>${marcasHtml}</td></tr>
      ${motivos ? `<tr><td colspan="6"><ul class="motivos">${motivos}</ul></td></tr>` : ''}`;
  }).join('');
  const porDia = [0, 0, 0, 0, 0, 0, 0];
  const nomesDia = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  equipe.filter(e => e.d).forEach(({ d }) => {
    const vistos = new Set();
    d.visitas.filter(v => dentro(v.data) && !v.semVisita && !v.extra && !v.adiadaPara).forEach(v => {
      const chave = v.data + '|' + v.lojaId;
      if (vistos.has(chave)) return; vistos.add(chave);
      porDia[new Date(v.data + 'T12:00:00').getDay()]++;
    });
  });
  const tabelaDias = `<h2 style="color:#b45309;font-size:14px;margin:22px 0 6px">Lojas atendidas por dia da semana</h2>
    <table><thead><tr>${nomesDia.map(n => `<th class="c">${n}</th>`).join('')}</tr></thead><tbody><tr>${porDia.map(q => `<td class="c">${q}</td>`).join('')}</tr></tbody></table>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Relatório ${n === 7 ? 'semanal' : 'mensal'} ${dataBR(ini)} a ${dataBR(hoje)}</title>
    <style>body{font-family:Arial,sans-serif;color:#111;padding:24px}h1{color:#b45309;font-size:20px;margin:0}p.sub{color:#555;margin:4px 0 16px}
    table{width:100%;border-collapse:collapse;font-size:13px}th{background:#f59e0b;color:#111;text-align:left;padding:8px}td{border-bottom:1px solid #ddd;padding:8px;vertical-align:top}
    td.c{text-align:center}.sub{color:#777;font-size:11px}ul.motivos{margin:4px 0 0;padding-left:18px;font-size:12px}</style></head><body>
    <h1>Relatório ${n === 7 ? 'semanal' : 'mensal'} da equipe</h1>
    <p class="sub">${esc((perfil && perfil.nome) || 'Agência')} · ${dataBR(ini)} a ${dataBR(hoje)} · gerado em ${new Date().toLocaleString('pt-BR')}</p>
    <table><thead><tr><th>Promotor e marcas</th><th class="c">Visitas</th><th class="c">Sem visita</th><th class="c">Adiadas</th><th class="c">Checklist</th><th>Retirado por marca</th></tr></thead>
    <tbody>${blocos || '<tr><td colspan="6">Nenhum promotor vinculado.</td></tr>'}</tbody></table>
    ${tabelaDias}
    </body></html>`;
  baixarArquivo(`Relatorio ${n === 7 ? 'semanal' : 'mensal'} ${hoje}.html`, html, 'text/html;charset=utf-8');
}

async function baixarPlanilhaEquipe() {
  const equipe = await dadosDaEquipe();
  const linhas = [];
  for (const { d, nome } of equipe) {
    if (!d) continue;
    const nomeLoja = (id) => (d.lojas.find(l => l.id === id) || {}).nome || '';
    linhas.push([`PROMOTOR: ${nome}`]);
    linhas.push(['VISITAS'], ['Data', 'Hora', 'Loja', 'Situação']);
    d.visitas.slice().sort((x, y) => (x.data + (x.hora || '')).localeCompare(y.data + (y.hora || '')))
      .forEach(v => linhas.push([dataBR(v.data), v.hora || '', v.lojaNome || nomeLoja(v.lojaId), v.adiadaPara ? 'Adiada para ' + dataBR(v.adiadaPara) : (v.semVisita ? 'Sem visita: ' + (v.motivo || '') : (v.extra ? 'Adiada de ' + dataBR(v.adiadaDe) : 'Visitada'))]));
    linhas.push([], ['SAÍDAS (vencidos retirados)'], ['Data retirada', 'Produto', 'Loja', 'Marca', 'Quantidade', 'Validade']);
    d.vencidos.forEach(v => linhas.push([dataBR(v.dataRetirada), v.nome, nomeLoja(v.lojaId), v.marcaNome || v.marca || '', v.qtd, dataBR(v.dataVenc)]));
    linhas.push([], []);
  }
  const csv = '\uFEFF' + linhas.map(r => r.map(c => `"${celulaSegura(c).replace(/"/g, '""')}"`).join(';')).join('\n');
  baixarArquivo(`Planilha equipe ${isoLocal(new Date())}.csv`, csv, 'text/csv;charset=utf-8');
}

async function baixarInformativos() {
  const linhas = ['Informativos enviados aos promotores', ''];
  for (const p of promotores) {
    linhas.push(`PROMOTOR: ${p.apelido || p.nome || 'Promotor'}`);
    const lista = (p.comentarios || []).slice().reverse();
    if (!lista.length) linhas.push('  (nenhum informativo)');
    lista.forEach(c => linhas.push(`  ${new Date(c.em).toLocaleString('pt-BR')} - ${c.texto}`));
    linhas.push('');
  }
  baixarArquivo(`Informativos ${isoLocal(new Date())}.txt`, '\uFEFF' + linhas.join('\n'), 'text/plain;charset=utf-8');
}

// ---------- caixas no estilo do app (no lugar das janelas do navegador) ----------
function caixa(msg, { confirmar = false } = {}) {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'fixed inset-0 z-[400] bg-black/85 flex items-center justify-center p-6';
    ov.innerHTML = `<div class="w-full max-w-sm card p-6 text-center">
      <div class="text-amber-500 font-black italic uppercase text-sm mb-2">Agência</div>
      <p class="text-gray-200 text-sm mb-6">${esc(msg)}</p>
      <div class="flex gap-2">
        ${confirmar ? '<button id="cx-nao" class="flex-1 py-3 rounded-xl border border-gray-700 text-gray-300 text-[10px] font-black uppercase">Cancelar</button>' : ''}
        <button id="cx-sim" class="flex-1 py-3 rounded-xl bg-amber-500 text-black text-[10px] font-black uppercase">OK</button>
      </div></div>`;
    document.body.appendChild(ov);
    const fechar = (v) => { ov.remove(); resolve(v); };
    ov.querySelector('#cx-sim').onclick = () => fechar(true);
    const nao = ov.querySelector('#cx-nao');
    if (nao) nao.onclick = () => fechar(false);
  });
}
window.alert = (msg) => { caixa(String(msg)); };
const confirmarTema = (msg) => caixa(msg, { confirmar: true });

// Tamanho do texto (normal ou grande), guardado neste aparelho
const aplicarTamanhoTexto = () => { document.documentElement.style.fontSize = localStorage.getItem('agencia_texto_grande') === '1' ? '19px' : ''; };
aplicarTamanhoTexto();
const VERSAO_AGENCIA = 'v4';
document.documentElement.classList.toggle('contraste', localStorage.getItem('agencia_contraste') === '1');
document.body.classList.toggle('compacta', localStorage.getItem('agencia_compacta') === '1');

// Faixa no topo quando não há internet
function atualizarFaixaConexao() {
  let f = document.getElementById('faixa-agencia');
  if (!navigator.onLine) {
    if (!f) {
      f = document.createElement('div');
      f.id = 'faixa-agencia';
      f.className = 'fixed top-0 left-0 right-0 z-[140] bg-red-600 text-white text-[11px] font-black uppercase text-center py-2';
      f.textContent = 'Sem internet. Mostrando os últimos dados salvos.';
      document.body.appendChild(f);
    }
  } else if (f) f.remove();
}
window.addEventListener('online', atualizarFaixaConexao);
window.addEventListener('offline', atualizarFaixaConexao);
atualizarFaixaConexao();

let user = null, perfil = null, email = null, promotores = [], convites = [], atual = null, mes = new Date(), cache = {}, criando = false, busca = sessionStorage.getItem('agencia_busca') || '';
let ultimoConviteLink = null;   // último link de convite por WhatsApp gerado nesta sessão
let gerandoConviteWa = false;  // evita gerar o mesmo convite duas vezes com duplo clique
let ultimoConviteWa = { nome: '', telefone: '' };   // valores digitados no convite por WhatsApp
let filtroPromotor = 'todos';
let painelFiltros = false;
let periodoRel = 7;
let ordemPromotores = 'nome';

// marca na barra inferior a seção que está aberta (Promotores, Equipe ou Pedidos)
let telaAtual = 'promotores';
// ---- voltar do cabeçalho (item 9): volta à tela anterior, não ao início ----
// Não existe pilha de histórico: guardamos só a restauração da última tela,
// calculada a partir de telaAtual (+ configSub) ANTES de cada navegação.
// abrirRelatorio e as telas de marcas/convites/planos não mudam telaAtual,
// então a tela de origem continua sendo a tela corrente na hora de salvar.
let telaAnteriorFn = null;
let restaurandoAnterior = false;
function restaurarTelaAtual() {
  if (telaAtual === 'equipe') return () => telaEquipeHoje();
  if (telaAtual === 'solicitacoes') return () => telaSolicitacoes();
  if (telaAtual === 'config') { const sub = configSub; return () => telaConfig(sub); }
  return () => telaPrincipal();
}
function salvarAnterior(destino) {
  if (restaurandoAnterior) return; // restauração não cria um novo "anterior"
  if (destino && destino === telaAtual) return; // re-render da mesma tela: não sobrescreve
  telaAnteriorFn = restaurarTelaAtual();
}
function voltarTela() {
  const f = telaAnteriorFn;
  telaAnteriorFn = null;
  if (f) { restaurandoAnterior = true; try { f(); } finally { restaurandoAnterior = false; } return; }
  telaPrincipal();
}
function marcarRodape() {
  document.querySelectorAll('#rodape-nav button').forEach((b) => {
    const ativo = (b.dataset.act === 'equipe-hoje' && telaAtual === 'equipe')
      || (b.dataset.act === 'solicitacoes' && telaAtual === 'solicitacoes')
      || (b.dataset.act === 'voltar' && telaAtual === 'promotores')
      || (b.dataset.act === 'config' && telaAtual === 'config');
    b.classList.toggle('ativa', ativo);
  });
}
// Tema claro/escuro (logo sem fundo no modo claro)
const LOGO_AG_CLARO = 'logo-agencia-modo-claro.png';
function aplicarTemaAg() {
  const trocaImgs = () => {
    const claro = localStorage.getItem('agencia_tema') === 'claro';
    document.documentElement.classList.toggle('tema-claro', claro);
    document.querySelectorAll('img').forEach((im) => {
      const src = im.getAttribute('src') || '';
      if (claro && /^logo\.png$/.test(src)) { im.dataset.logoEscuro = im.dataset.logoEscuro || src; im.setAttribute('src', LOGO_AG_CLARO); }
      else if (!claro && im.dataset.logoEscuro) im.setAttribute('src', im.dataset.logoEscuro);
    });
  };
  trocaImgs();
  if (!window.__temaObsAg) { window.__temaObsAg = new MutationObserver(trocaImgs); window.__temaObsAg.observe(document.body, { childList: true, subtree: true }); }
}
const tela = (html) => { $('#corpo').innerHTML = html; if (window.lucide) lucide.createIcons(); marcarRodape(); };
const erroBox = (msg) => msg ? `<p class="text-red-400 text-sm mb-3">${esc(msg)}</p>` : '';
const ligarForm = (id, fn) => { const f = document.getElementById(id); if (f) f.addEventListener('submit', fn); };
const msgErro = (e) => {
  const c = (e && e.code) || '';
  if (c === 'auth/email-already-in-use') return 'Este e-mail já tem conta. Entre com ele.';
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found'].includes(c)) return 'E-mail ou senha incorretos.';
  if (c === 'auth/weak-password') return 'Senha muito fraca (mínimo 6 caracteres).';
  if (c === 'auth/invalid-email') return 'E-mail inválido.';
  if (c === 'auth/network-request-failed' || c === 'unavailable') return 'Sem conexão. Verifique a internet e tente de novo.';
  if (c === 'auth/too-many-requests') return 'Muitas tentativas. Aguarde alguns minutos.';
  if (c === 'permission-denied') return 'Sem permissão. Saia da conta e entre de novo.';
  if (c === 'auth/requires-recent-login') return 'Por segurança, saia e entre de novo.';
  return 'Algo não deu certo. Verifique a internet e tente de novo.';
};

// ---------- validação do cadastro ----------
function validar(f, comSenha) {
  if (!String(f.nome || '').trim() || String(f.nome).trim().length < 3) return 'Informe o nome da agência.';
  if (soNumeros(f.cnpj).length !== 14) return 'O CNPJ precisa ter 14 números.';
  if (!UFS.includes(f.uf)) return 'Escolha o estado de atuação.';
  if (soNumeros(f.telefone).length < 10) return 'Informe o WhatsApp com DDD.';
  if (String(f.endereco || '').trim().length < 5) return 'Informe o endereço da agência.';
  if (comSenha) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(f.email || '').trim())) return 'E-mail inválido.';
    if (String(f.senha || '').length < 6) return 'A senha precisa ter pelo menos 6 caracteres.';
    if (f.senha !== f.confirma) return 'As senhas não conferem.';
  }
  return null;
}
const perfilDe = (f, emailConta) => ({
  nome: String(f.nome).trim().slice(0, 100),
  cnpj: soNumeros(f.cnpj),
  uf: f.uf,
  telefone: soNumeros(f.telefone),
  endereco: String(f.endereco).trim().slice(0, 200),
  email: emailConta,
  criadoEm: new Date(),
});

// ---------- telas de entrada ----------
function telaEntrar(msg = '') {
  $('#topo').classList.add('hidden');
  const nav = $('#rodape-nav'); if (nav) { nav.classList.add('hidden'); document.body.classList.remove('com-rodape'); }
  tela(`
    <section class="min-h-[85vh] flex flex-col justify-center" style="padding-top:8px">
      <div class="flex items-center">
        <div style="width:126px;display:flex;justify-content:center;flex-shrink:0">
          <img src="logo.png" alt="" style="width:116px;height:116px;object-fit:contain">
        </div>
        <div class="text-left" style="min-width:0">
          <div class="text-[9px] font-semibold text-gray-500 uppercase" style="letter-spacing:.32em">Agência</div>
          <div class="text-2xl font-semibold text-gray-100 leading-tight mt-1">Promotores</div>
          <div class="text-[11px] text-gray-400 mt-2 leading-snug">Visão executiva da sua equipe</div>
        </div>
      </div>
      <div class="w-full mt-8" style="background:#14171c;border:1px solid #2a2f37;border-left:3px solid #f97316;border-radius:6px;padding:20px 16px">
        ${erroBox(msg)}
        <form id="f-entrar" class="w-full space-y-3 text-left">
          <input name="email" type="email" placeholder="E-mail" class="campo" required>
          <input name="senha" type="password" placeholder="Senha" class="campo" required>
          <button class="btn-line">Entrar com e-mail</button>
          <div class="flex gap-2 mt-3"><a href="https://promotor-ajudante.vercel.app/apresentacao.html?app=agencia" class="flex-1 text-center py-3 px-3 rounded-xl border-[1.5px] border-amber-500 text-amber-500 font-black text-[11px] uppercase tracking-wide leading-tight">Saiba mais sobre o app</a><a href="https://promotor-ajudante.vercel.app/planos-agencia.html" class="flex-1 text-center py-3 px-3 rounded-xl border-[1.5px] border-amber-500 text-amber-500 font-black text-[11px] uppercase tracking-wide leading-tight">Planos</a></div>
        </form>
      </div>
      <p class="text-center text-[11px] text-gray-500 mt-4">Design e criação: <a href="https://www.instagram.com/melo.staff/" target="_blank" rel="noopener" class="font-semibold" style="color:#f97316;text-decoration:none">Melo Staff</a></p>
      <p class="text-center mt-3"><a href="https://www.instagram.com/promotorajudante" target="_blank" rel="noopener" class="text-[12px] font-bold text-gray-500"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-2px"><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg> @promotorajudante</a></p>
      <button data-act="esqueci" class="text-gray-500 text-xs font-black uppercase mt-6 text-center">Esqueci a senha</button>
      <button data-act="trocar-perfil" class="text-gray-500 text-[10px] font-black uppercase mt-2 text-center">Sou promotor? Trocar perfil</button>
      <button data-act="ir-criar" class="text-amber-500 text-xs font-black uppercase mt-6 text-center">Criar conta da agência</button>
    </section>`);
  ligarForm('f-entrar', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try { await signInWithEmailAndPassword(auth, String(f.email).trim(), f.senha); }
    catch (err) { telaEntrar(msgErro(err)); }
  });
}

function telaCriar(msg = '', v = {}) {
  $('#topo').classList.add('hidden');
  tela(`
    <button data-act="ir-entrar" class="text-amber-500 text-[11px] font-black uppercase mb-4">← Voltar</button>
    <div class="text-2xl font-black text-amber-500 italic uppercase mb-1">Criar conta</div>
    <p class="text-gray-500 text-xs mb-4">Os dados abaixo ficam ligados à agência.</p>
    ${erroBox(msg)}
    <form id="f-criar" class="space-y-3">
      <input name="nome" class="campo" placeholder="Nome da agência" value="${esc(v.nome || '')}" required>
      <input name="cnpj" inputmode="numeric" class="campo" placeholder="CNPJ (14 números)" value="${esc(v.cnpj || '')}" required>
      <select name="uf" class="campo" required><option value="">Estado de atuação</option>${ufOptions(v.uf)}</select>
      <input name="telefone" inputmode="tel" class="campo" placeholder="WhatsApp com DDD" value="${esc(v.telefone || '')}" required>
      <input name="endereco" class="campo" placeholder="Endereço da agência" value="${esc(v.endereco || '')}" required>
      <input name="email" type="email" class="campo" placeholder="E-mail de acesso" value="${esc(v.email || '')}" required>
      <input name="senha" type="password" class="campo" placeholder="Senha (mínimo 6)" required>
      <input name="confirma" type="password" class="campo" placeholder="Confirmar senha" required>
      <button class="btn mt-2">Criar conta</button>
    </form>`);
  ligarForm('f-criar', criarConta);
}

async function criarConta(e) {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const erro = validar(f, true);
  if (erro) return telaCriar(erro, f);
  criando = true;
  try {
    const cred = await createUserWithEmailAndPassword(auth, String(f.email).trim(), f.senha);
    await setDoc(doc(db, 'agencias', cred.user.uid), perfilDe(f, String(f.email).trim().toLowerCase()));
    await sendEmailVerification(cred.user);
    criando = false;
    await handleUser(cred.user);
  } catch (err) {
    criando = false;
    console.error(err);
    telaCriar(msgErro(err), f);
  }
}

function telaVerificar() {
  $('#topo').classList.add('hidden');
  tela(`
    <section class="min-h-[85vh] flex flex-col items-center justify-center text-center px-4">
      <div class="text-2xl font-black text-amber-500 italic uppercase mb-3">Confirme seu e-mail</div>
      <p class="text-gray-400 text-sm mb-6">Enviamos um e-mail de confirmação para <b class="text-white">${esc(user.email)}</b>. Confirme pelo link e volte aqui (confira também a caixa de spam).</p>
      <button data-act="ja-confirmei" class="btn">Já confirmei</button>
      <button data-act="reenviar" class="btn-line mt-3">Reenviar e-mail</button>
      <button data-act="sair" class="text-gray-500 text-xs font-black uppercase mt-6">Sair</button>
    </section>`);
}

function telaComplemento(msg = '', v = {}) {
  $('#topo').classList.add('hidden');
  tela(`
    <div class="text-2xl font-black text-amber-500 italic uppercase mb-1">Dados da agência</div>
    <p class="text-gray-500 text-xs mb-4">Falta só completar o cadastro para continuar.</p>
    ${erroBox(msg)}
    <form id="f-complemento" class="space-y-3">
      <input name="nome" class="campo" placeholder="Nome da agência" value="${esc(v.nome || '')}" required>
      <input name="cnpj" inputmode="numeric" class="campo" placeholder="CNPJ (14 números)" value="${esc(v.cnpj || '')}" required>
      <select name="uf" class="campo" required><option value="">Estado de atuação</option>${ufOptions(v.uf)}</select>
      <input name="telefone" inputmode="tel" class="campo" placeholder="WhatsApp com DDD" value="${esc(v.telefone || '')}" required>
      <input name="endereco" class="campo" placeholder="Endereço da agência" value="${esc(v.endereco || '')}" required>
      <button class="btn mt-2">Salvar e continuar</button>
    </form>
    <button data-act="sair" class="text-gray-500 text-xs font-black uppercase mt-6 w-full">Sair</button>`);
  ligarForm('f-complemento', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const erro = validar(f, false);
    if (erro) return telaComplemento(erro, f);
    try {
      await setDoc(doc(db, 'agencias', user.uid), perfilDe(f, email));
      await handleUser(user);
    } catch (err) { console.error(err); telaComplemento('Não foi possível salvar. Verifique a internet e tente de novo.', f); }
  });
}

// ---------- convidar promotores (ao menos um) ----------
function telaConvidar(msg = '', valor = '', aba = 'email') {
  $('#topo').classList.add('hidden');
  const tab = (id, rotulo) => `<button data-act="aba-convite" data-aba="${id}" class="px-4 py-2 rounded-full text-[11px] font-black uppercase ${aba === id ? 'bg-amber-500 text-black' : 'text-gray-400 border border-gray-700'}">${rotulo}</button>`;
  const linkCard = ultimoConviteLink ? `<div class="card p-4 mb-3">
      <div class="text-[9px] text-gray-500 font-black uppercase mb-1">Link do convite</div>
      <div class="text-white font-bold text-sm break-all mb-3">${esc(ultimoConviteLink.url)}</div>
      <a href="${esc(ultimoConviteLink.waUrl)}" target="_blank" rel="noopener" class="btn block text-center mb-2" style="background:#22c55e">Abrir no WhatsApp</a>
      <button id="btn-copiar-link" data-act="copiar-link-convite" class="btn-line w-full">Copiar link</button>
      <p class="text-[11px] text-gray-400 mt-3">Vale 15 dias · o promotor aceita no app</p>
    </div>` : '';
  tela(`
    ${convites.length ? '<button data-act="voltar" class="text-amber-500 text-[11px] font-black uppercase mb-4">← Voltar</button>' : ''}
    <div class="text-2xl font-black text-amber-500 italic uppercase mb-1">Convidar promotor</div>
    <div class="flex gap-2 mb-4">${tab('email', 'E-mail')}${tab('whatsapp', 'WhatsApp')}</div>
    ${aba === 'whatsapp' ? `
    <p class="text-gray-500 text-xs mb-4">Informe o nome e o WhatsApp do promotor. O app gera um link exclusivo para ele aceitar no app. O link vale 15 dias.</p>
    ${erroBox(msg)}
    <form id="f-convidar-wa" class="space-y-3">
      <div><div class="text-[9px] text-gray-500 font-black uppercase mb-1">Nome do promotor</div><input name="nome" class="campo" maxlength="60" placeholder="Ex.: João Silva" value="${esc(ultimoConviteWa.nome)}" required></div>
      <div><div class="text-[9px] text-gray-500 font-black uppercase mb-1">WhatsApp</div><input name="telefone" class="campo" inputmode="tel" placeholder="(48) 9 9999-9999" value="${esc(ultimoConviteWa.telefone)}" required></div>
      <button class="btn">Gerar link</button>
    </form>
    ${linkCard}` : `
    <p class="text-gray-500 text-xs mb-4">Informe o e-mail de pelo menos um promotor. Ele recebe o convite no app e precisa aceitar. O convite vale 15 dias.</p>
    ${erroBox(msg)}
    <form id="f-convidar" class="space-y-3">
      <textarea name="emails" rows="4" class="campo" placeholder="Um e-mail por linha" required>${esc(valor)}</textarea>
      <button class="btn">Enviar convite(s)</button>
    </form>`}
    <button data-act="sair" class="text-gray-500 text-xs font-black uppercase mt-6 w-full">Sair</button>`);
  ligarForm('f-convidar', enviarConvites);
  ligarForm('f-convidar-wa', gerarConviteWhatsapp);
}

async function enviarConvites(e) {
  e.preventDefault();
  const texto = String(new FormData(e.target).get('emails') || '');
  const lista = [...new Set(texto.split(/[\n,; ]+/).map(x => x.trim().toLowerCase()).filter(Boolean))];
  if (!lista.length) return telaConvidar('Informe pelo menos um e-mail de promotor.', texto);
  const invalidos = lista.filter(x => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x) || x === email);
  if (invalidos.length) return telaConvidar('E-mail inválido ou da própria agência: ' + invalidos.join(', '), lista.join('\n'));
  const agora = new Date(), expira = new Date(agora.getTime() + 15 * 86400000);
  try {
    for (const pe of lista) {
      await setDoc(doc(db, 'convites', pe, 'pedidos', user.uid), {
        agenciaUid: user.uid, agenciaNome: perfil.nome, agenciaEmail: email, promotorEmail: pe,
        status: 'pendente', criadoEm: agora, expiraEm: expira,
      });
      await setDoc(doc(db, 'agencias', user.uid, 'convites', pe), { promotorEmail: pe, status: 'pendente', criadoEm: agora, expiraEm: expira });
    }
    await carregarConvites();
    telaPrincipal();
  } catch (err) { console.error(err); telaConvidar('Não consegui enviar os convites. Tente de novo.', lista.join('\n')); }
}

// ---------- convite por WhatsApp (link compartilhável) ----------
function codigoConvite() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const rnd = new Uint32Array(6);
  if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(rnd);
  let c = '';
  for (let i = 0; i < 6; i++) c += chars[(rnd[i] || Math.floor(Math.random() * 4294967296)) % chars.length];
  return 'MELO-' + c;
}
const waFone = (telefone) => { const d = String(telefone || '').replace(/\D/g, ''); return d.length <= 11 ? '55' + d : d; };
const waUrlConvite = (c) => {
  const url = 'https://promotor-ajudante.vercel.app/?convite=' + c.codigo;
  return 'https://wa.me/' + waFone(c.telefone) + '?text=' + encodeURIComponent(`Olá, ${c.promotorNome || 'promotor'}! A ${perfil.nome} te convidou para a equipe no Promotor Ajudante. Aceite aqui: ${url}`);
};
const foneBR = (t) => {
  const d = String(t || '').replace(/\D/g, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  if (d.length === 13) return `+${d.slice(0, 2)} (${d.slice(2, 4)}) ${d.slice(4, 5)} ${d.slice(5, 9)}-${d.slice(9)}`;
  if (d.length === 12) return `+${d.slice(0, 2)} (${d.slice(2, 4)}) ${d.slice(4, 8)}-${d.slice(8)}`;
  return d;
};
async function gerarConviteWhatsapp(e) {
  e.preventDefault();
  if (gerandoConviteWa) return;
  const fd = new FormData(e.target);
  const nome = String(fd.get('nome') || '').trim().slice(0, 60);
  const telefone = String(fd.get('telefone') || '').replace(/\D/g, '');
  ultimoConviteWa = { nome, telefone };
  if (nome.length < 2) return telaConvidar('Informe o nome do promotor (ao menos 2 letras).', '', 'whatsapp');
  if (telefone.length < 10 || telefone.length > 13) return telaConvidar('Informe um WhatsApp válido com DDD (10 a 13 dígitos).', '', 'whatsapp');
  gerandoConviteWa = true;
  const codigo = codigoConvite();
  const url = 'https://promotor-ajudante.vercel.app/?convite=' + codigo;
  const agora = new Date(), expira = new Date(agora.getTime() + 15 * 86400000);
  try {
    await setDoc(doc(db, 'convitesLink', codigo), {
      agenciaUid: user.uid, agenciaNome: perfil.nome, agenciaEmail: email, nomePromotor: nome, telefone,
      status: 'pendente', criadoEm: agora, expiraEm: expira,
    });
    await setDoc(doc(db, 'agencias', user.uid, 'convites', codigo), { promotorNome: nome, telefone, tipo: 'whatsapp', codigo, status: 'pendente', criadoEm: agora, expiraEm: expira });
    ultimoConviteLink = { codigo, nome, telefone, url, waUrl: waUrlConvite({ codigo, telefone, promotorNome: nome }), expiraEm: expira };
    await carregarConvites();
    telaConvidar('', '', 'whatsapp');
  } catch (err) { console.error(err); telaConvidar('Não consegui gerar o link. Tente de novo.', '', 'whatsapp'); }
  finally { gerandoConviteWa = false; }
}
function compartilharConvite(codigo) {
  const c = convites.find(x => x.codigo === codigo);
  if (!c) return;
  window.open(waUrlConvite(c), '_blank');
}
async function copiarLinkConvite() {
  if (!ultimoConviteLink) return;
  const url = ultimoConviteLink.url;
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch (e2) {}
    document.body.removeChild(ta);
  }
  const btn = document.getElementById('btn-copiar-link');
  if (btn) { btn.textContent = ok ? 'Link copiado ✓' : 'Não consegui copiar'; setTimeout(() => { if (btn.isConnected) btn.textContent = 'Copiar link'; }, 2000); }
  else if (!ok) alert('Não consegui copiar o link: ' + url);
}

// ---------- fluxo de entrada ----------
async function carregarConvites() {
  const s = await getDocs(collection(db, 'agencias', user.uid, 'convites'));
  convites = s.docs.map(d => { const v = d.data(); return v.tipo === 'whatsapp' ? { ...v } : { promotorEmail: d.id, ...v }; });
}

async function handleUser(u) {
  if (criando) return;
  user = u;
  if (!u) return telaEntrar();
  email = (u.email || '').toLowerCase();
  const porSenha = u.providerData.some(p => p.providerId === 'password');
  if (porSenha && !u.emailVerified) return telaVerificar();
  const snap = await getDoc(doc(db, 'agencias', u.uid));
  perfil = snap.exists() ? snap.data() : null;

  if (!perfil) return telaComplemento();
  renovarTokenNotificacao();   // se a permissão já estiver liberada, renova o registro deste aparelho em silêncio
  // teste de 60 dias começa na primeira entrada (contas antigas: começa agora)
  if (!perfil.inicioTeste) {
    await updateDoc(doc(db, 'agencias', u.uid), { inicioTeste: serverTimestamp() }).catch(() => {});
    perfil.inicioTeste = { toMillis: () => Date.now() };
  }
  const assinSnap = await getDoc(doc(db, 'assinaturas', u.uid)).catch(() => null);
  const assin = assinSnap && assinSnap.exists() ? assinSnap.data() : null;
  if (!temAcessoAgencia(perfil, assin)) return telaBloqueio();
  if (new URLSearchParams(location.search).get('assinar') === '1') {
    const planoEscolhido = new URLSearchParams(location.search).get('plano');
    if (planoEscolhido === 'anual' || planoEscolhido === 'mensal') planoTipo = planoEscolhido;
    history.replaceState(null, '', location.pathname);
    const v0 = await getDocs(collection(db, 'vinculos', email, 'promotores'));
    promotores = v0.docs.map(d => ({ uid: d.id, ...d.data() }));
    return telaPlanos();
  }
  await carregarConvites();
  const vinc = await getDocs(collection(db, 'vinculos', email, 'promotores'));
  promotores = vinc.docs.map(d => ({ uid: d.id, ...d.data() }));
  if (!promotores.length && !convites.length) return telaConvidar();
  telaPrincipal();
}

aplicarTemaAg();
onAuthStateChanged(auth, handleUser);

// ---------- tela principal ----------
function telaPrincipal() {
  salvarAnterior('promotores');
  telaAtual = 'promotores';
  ouvirSolicitacoes();
  const nav = $('#rodape-nav'); if (nav) { nav.classList.remove('hidden'); document.body.classList.add('com-rodape'); }
  $('#topo').classList.remove('hidden');
  $('#titulo').textContent = 'Promotores';
  ouvirPresenca();
  const rotulo = $('#rotulo-agencia'); if (rotulo) rotulo.textContent = 'Agência' + ((perfil && (perfil.nomeExibido || perfil.nome)) ? ' · ' + (perfil.nomeExibido || perfil.nome) : '');
  const marcasTopo = $('#marcas-topo'); if (marcasTopo) marcasTopo.innerHTML = marcasAgencia().map(m => logosMarcas()[m] ? `<img src="${logosMarcas()[m]}" alt="${esc(m)}" class="inline-block h-6 w-auto mr-3 align-middle">` : `<span class="mr-3">${esc(m)}</span>`).join('');
  atual = null;
  tela(`
    ${('Notification' in window) && Notification.permission !== 'granted' ? `<button data-act="ativar-notif" class="card p-4 mb-4 w-full text-left block"><div class="text-white font-black italic uppercase text-sm">Ativar notificações</div><div class="text-gray-500 text-[11px] mt-1">Receba aviso no celular quando um promotor pedir aprovação ou concluir a rota</div></button>` : ''}
    ${solicitacoesAg.length ? `<button data-act="solicitacoes" class="card p-4 mb-4 w-full text-left block" style="border:1px solid rgba(245,158,11,0.6)"><div class="text-amber-500 font-black italic uppercase text-sm">Solicitações pendentes · ${solicitacoesAg.length}</div><div class="text-gray-400 text-[11px] mt-1">Sem visita, adiar visita ou dias de visita aguardando sua aprovação</div></button>` : ''}
    <div id="contagem-equipe" class="text-xs text-gray-500 mb-3"></div>
    ${ultimaLiberacao() ? '<button data-act="config-sub" data-sub="relatorios" class="card p-4 mb-4 w-full text-left block" style="border:1px solid rgba(245,158,11,0.6)"><div class="text-amber-500 font-black italic uppercase text-sm">Relatório semanal disponível</div><div class="text-gray-500 text-[11px] mt-1">Toque para baixar</div></button>' : ''}
    ${barraCumprimento()}
    <div class="flex gap-2 mb-4">
      <div class="flex-1 relative">
        <i data-lucide="search" class="w-4 h-4 absolute text-gray-500" style="left:16px;top:50%;transform:translateY(-50%)"></i>
        <input id="busca" class="campo" style="padding-left:44px" placeholder="Pesquisar promotor" value="${esc(busca)}">
      </div>
      <button data-act="voz" class="px-4 rounded-2xl border border-amber-500 text-amber-500" aria-label="Pesquisar por voz"><i data-lucide="mic" class="w-5 h-5"></i></button>
      <button data-act="filtros-toggle" class="px-3 rounded-2xl border border-gray-700 text-gray-300" aria-label="Filtros"><i data-lucide="sliders-horizontal" class="w-5 h-5"></i></button>
    </div>
    <div id="contagem-busca" class="text-[11px] text-gray-500 -mt-2 mb-3"></div>
    ${painelFiltros ? painelFiltrosHtml() : ''}
    ${semPendencias() ? '<p class="text-[11px] text-green-400 font-bold mb-3">Nenhum promotor com pendências hoje.</p>' : ''}
    <div id="lista-promotores"></div>`);
  const campoBusca = $('#busca'); if (campoBusca) campoBusca.addEventListener('input', () => { busca = campoBusca.value; sessionStorage.setItem('agencia_busca', busca); renderListaPromotores(); });
  renderListaPromotores();
  atualizarOnline();
  if (user && !localStorage.getItem('agencia_tutorial_visto_' + user.uid)) mostrarTutorial();
}

// Resumo da equipe de hoje: visitas feitas, sem visita e saídas, com alerta de quem não registrou visita
async function carregarResumo() {
  const box = $('#resumo-equipe'); if (!box) return;
  if (!promotores.length) { box.innerHTML = '<div class="card p-4 text-gray-500 text-xs">Nenhum promotor na equipe ainda.</div>'; ultimoResumo = null; return; }
  const temCache = promotores.every(p => cache[p.uid]);
  if (!temCache) box.innerHTML = `<div class="card p-4 text-gray-500 text-xs">Carregando andamento de hoje: <span id="progresso-carr">0</span> de ${promotores.length}...</div>`;
  const hoje = isoLocal(new Date()), dia = new Date().getDay();
  let prontos = 0;
  const resultados = [];
  const ordenar = (arr) => [...arr].sort((x, y) => (x.p.apelido || x.p.nome || '').localeCompare(y.p.apelido || y.p.nome || '', 'pt-BR'));
  const linhas = await Promise.all(promotores.map(async p => {
    try {
      const d = await dadosComRetry(p.uid);
      const previstas = new Set([
        ...d.lojas.filter(l => diasDaLoja(l).includes(dia) && !d.visitas.some(v => v.lojaId === l.id && v.data === hoje && v.adiadaPara)).map(l => l.id),
        ...d.visitas.filter(v => v.extra && v.data === hoje).map(v => v.lojaId),
      ]).size;
      const feitas = new Set(d.visitas.filter(v => v.data === hoje && !v.semVisita && !v.extra).map(v => v.lojaId)).size;
      const semVisita = d.visitas.filter(v => v.data === hoje && v.semVisita && !v.adiadaPara).length;
      const adiadas = new Set(d.visitas.filter(v => v.data === hoje && v.adiadaPara).map(v => v.lojaId)).size;
      const motivos = d.visitas.filter(v => v.data === hoje && v.semVisita && !v.adiadaPara).map(v => ({ loja: v.lojaNome || '', motivo: v.motivo || '' }));
      const saidas = d.vencidos.filter(v => v.dataRetirada === hoje).reduce((t, v) => t + (Number(v.qtd) || 0), 0);
      const semana = resumoDias(d, 7);
      const semF = semana.reduce((t, s) => t + s.feitas, 0), semP = semana.reduce((t, s) => t + s.previstas, 0);
      const mes = resumoDias(d, 30);
      const mesF = mes.reduce((t, s) => t + s.feitas, 0), mesP = mes.reduce((t, s) => t + s.previstas, 0);
      const trim = resumoDias(d, 90);
      const triF = trim.reduce((t, s) => t + s.feitas, 0), triP = trim.reduce((t, s) => t + s.previstas, 0);
      // Registro da rota concluída do dia (o selo lê este doc; sem ele não há selo)
      const rcSnap = await getDoc(doc(db, 'rotasConcluidas', p.uid + '_' + hoje)).catch(() => null);
      const rotaConcluida = (rcSnap && rcSnap.exists()) ? { hora: rcSnap.data().hora || '', total: rcSnap.data().total || 0, feitas: rcSnap.data().feitas || 0 } : null;
      const r = { p, ok: true, previstas, feitas, semVisita, adiadas, motivos, saidas, semF, semP, mesF, mesP, triF, triP, rotaConcluida, pont7: pontualidadeDias(semana), pont30: pontualidadeDias(mes), pont90: pontualidadeDias(trim) };
      resultados.push(r); renderResumoTabela(ordenar(resultados), hoje);
      return r;
    } catch (e) { console.error(e); const r = { p, ok: false }; resultados.push(r); renderResumoTabela(ordenar(resultados), hoje); return r; }
    finally { prontos++; const c = $('#progresso-carr'); if (c) c.textContent = prontos; }
  }));
  renderResumoTabela(ordenar(linhas), hoje);
}

function renderResumoTabela(ordenados, hoje) {
  const box = $('#resumo-equipe'); if (!box) return;
  ultimoResumo = { hoje, ordenados };
  const resolvidas = (l) => l.feitas + l.semVisita + l.adiadas;
  const situacao = (l) => {
    if (!l.ok) return ['Erro', 'text-red-400 border-red-500/50', 'alert-circle'];
    if (l.previstas === 0 && l.adiadas === 0) return ['Sem dia hoje', 'text-gray-400 border-gray-700', 'minus-circle'];
    if (l.feitas === 0 && l.semVisita === 0 && l.adiadas === 0) return ['Sem visita', 'text-red-400 border-red-500/60', 'alert-triangle'];
    if (resolvidas(l) >= l.previstas) return ['Concluído', 'text-black bg-amber-500 border-amber-500', 'check-circle'];
    return ['Em andamento', 'text-amber-500 border-amber-500/60', 'clock'];
  };
  const linhasHtml = ordenados.map((l, i) => {
    const nome = esc(l.p.apelido || l.p.nome || 'Promotor');
    const zebra = i % 2 ? 'bg-black/30' : '';
    if (!l.ok) return `<tr data-act="relatorio" data-uid="${esc(l.p.uid)}" class="${zebra} border-t border-gray-800 cursor-pointer"><td class="px-4 py-3 text-white font-bold">${nome}</td><td colspan="4" class="px-2 py-3 text-red-400 text-xs">Erro ao carregar</td></tr>`;
    const [txt, cls, icone] = situacao(l);
    // Selo verde da rota concluída: só com o registro do dia E a rota ainda completa no ao vivo
    const seloRota = (l.rotaConcluida && txt === 'Concluído') ? `<span class="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md border border-green-500/60 text-green-400 text-[9px] font-black uppercase whitespace-nowrap">✓ Rota concluída às ${esc(l.rotaConcluida.hora)}</span>` : '';
    const pct = l.previstas ? Math.min(100, Math.round(resolvidas(l) / l.previstas * 100)) : 0;
    return `<tr data-act="relatorio" data-uid="${esc(l.p.uid)}" class="${zebra} border-t border-gray-800 cursor-pointer">
      <td class="px-2 py-3 align-top"><div class="text-white font-bold leading-tight break-words">${nome}</div><span class="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md border text-[9px] font-black uppercase whitespace-nowrap ${cls}"><i data-lucide="${icone}" class="w-3 h-3"></i>${txt}</span>${seloRota}${l.motivos.map(m => `<div class="text-[10px] text-gray-400 mt-1 leading-tight break-words max-w-[9rem]"><span class="text-gray-500">${esc(m.loja || 'Loja')}:</span> <span class="text-gray-200">${esc(m.motivo || 'sem motivo')}</span></div>`).join('')}</td>
      <td class="px-2 py-3 text-center"><div class="text-amber-500 font-black">${l.feitas}<span class="text-gray-500 font-bold"> / ${l.previstas}</span></div><div class="h-1.5 w-16 mx-auto mt-1 rounded bg-gray-800 overflow-hidden"><div class="h-1.5 bg-amber-500" style="width:${pct}%"></div></div></td>
      <td class="px-2 py-3 text-center font-black ${l.semVisita ? 'text-red-400' : 'text-gray-600'}">${l.semVisita}</td>
      <td class="px-2 py-3 text-center font-black ${l.adiadas ? 'text-amber-500' : 'text-gray-600'}">${l.adiadas}</td>
      <td class="px-2 py-3 text-right font-black text-amber-500">${l.saidas}<span class="text-gray-500 font-bold text-[10px]"> un.</span></td>
    </tr>`;
  }).join('');
  const T = ordenados.filter(l => l.ok).reduce((t, l) => ({ f: t.f + l.feitas, p: t.p + l.previstas, s: t.s + l.semVisita, a: t.a + l.adiadas, u: t.u + l.saidas }), { f: 0, p: 0, s: 0, a: 0, u: 0 });
  const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const rank = rankingDe(ordenados, janelaRanking);
  // Aviso da rota concluída no topo de Equipe Hoje (a mais recente do dia, se ainda completa)
  const concluidas = ordenados.filter(l => l.ok && l.rotaConcluida && situacao(l)[0] === 'Concluído').sort((a, b) => (b.rotaConcluida.hora || '').localeCompare(a.rotaConcluida.hora || ''));
  const avisoRota = concluidas.length ? (() => { const c = concluidas[0]; return `<div class="card p-4 mb-4" style="border:1px solid #22c55e"><div class="text-green-400 text-[10px] font-black uppercase">✓ Agência Ajudante · ${esc(c.rotaConcluida.hora)}</div><div class="text-white font-black text-lg">Rota concluída</div><div class="text-gray-300 text-xs">${esc(c.p.apelido || c.p.nome || 'Promotor')} concluiu a rota de hoje</div><div class="text-gray-300 text-xs">${c.rotaConcluida.feitas} de ${c.rotaConcluida.total} lojas</div></div>`; })() : '';
  box.innerHTML = `${avisoRota}<div class="card overflow-hidden mb-4">
    <div class="px-4 pt-4 pb-3 flex items-end justify-between border-b border-amber-500/30">
      <div><div class="text-[9px] text-gray-500 font-black uppercase">Andamento do dia</div><div class="text-amber-500 font-black italic uppercase text-xl">${dataBR(hoje)}</div></div>
      <div class="text-[10px] text-gray-500">Atualizado ${hora}</div>
    </div>
    <div>
      <table class="w-full text-[11px] table-fixed">
        <thead><tr class="text-[9px] text-gray-500 font-black uppercase whitespace-nowrap">
          <th class="px-2 py-2 text-left w-[34%]">Promotor</th><th class="px-2 py-2 text-center">Visitas</th><th class="px-2 py-2 text-center">Sem visita</th><th class="px-2 py-2 text-center">Adiadas</th><th class="px-2 py-2 text-right">Retirado</th>
        </tr></thead>
        <tbody>${linhasHtml}</tbody>
        <tfoot><tr class="border-t-2 border-amber-500 bg-amber-500/10">
          <td class="px-2 py-3 text-amber-500 font-black uppercase text-[10px]">Total</td>
          <td class="px-2 py-3 text-center text-amber-500 font-black">${T.f} / ${T.p}</td>
          <td class="px-2 py-3 text-center text-red-400 font-black">${T.s}</td>
          <td class="px-2 py-3 text-center text-amber-500 font-black">${T.a}</td>
          <td class="px-2 py-3 text-right text-amber-500 font-black">${T.u} un.</td>
        </tr></tfoot>
      </table>
    </div>
  </div>
  <div class="card p-4">
    <div class="flex items-center justify-between mb-3"><div class="text-[9px] text-gray-500 font-black uppercase">Ranking · últimos ${janelaRanking} dias</div><div class="flex gap-1">${[7, 30, 90].map(n => `<button data-act="janela-ranking" data-dias="${n}" class="px-2 py-1 rounded-lg text-[10px] font-black ${janelaRanking === n ? 'bg-amber-500 text-black' : 'border border-gray-700 text-gray-400'}">${n}d</button>`).join('')}</div></div>
    ${rank.map((r, i) => `<div class="flex items-center justify-between py-2 border-b border-gray-800 last:border-0">
      <span class="text-gray-200 text-sm"><span class="font-black ${i === 0 ? 'text-yellow-400' : i === 1 ? 'text-gray-300' : i === 2 ? 'text-orange-400' : 'text-amber-500'}">${i + 1}º</span> ${esc(r.nome)}</span>
      <span class="text-xs"><span class="text-amber-500 font-black">${r.pct}%</span> <span class="text-gray-500">${r.f} de ${r.p} · média ${(r.f / janelaRanking).toFixed(1)}/dia · pont. ${r.pont}%</span></span>
    </div>`).join('') || '<div class="text-gray-500 text-xs">Sem dados na semana.</div>'}
  </div>`;
  if (window.lucide) lucide.createIcons();
}

function renderListaPromotores() {
  const box = $('#lista-promotores'); if (!box) return;
  if (!promotores.length) {
    box.innerHTML = '<p class="text-gray-500 text-sm">Nenhum promotor aceitou o convite ainda.</p>';
    return;
  }
  const termo = norm(busca);
  const ordenados = promotores
    .filter(p => norm(p.apelido || p.nome).includes(termo) || (p.marcas || []).some(m => norm(m).includes(termo)))
    .filter(passaFiltro)
    .sort((a, b) => {
      const fa = fixados().includes(a.uid) ? 0 : 1, fb = fixados().includes(b.uid) ? 0 : 1;
      if (fa !== fb) return fa - fb;
      if (ordemPromotores === 'visitas' || ordemPromotores === 'pendencias') {
        const x = pendenciaDe(a.uid), y = pendenciaDe(b.uid);
        return ordemPromotores === 'visitas' ? y.feitas - x.feitas : y.pendentes - x.pendentes;
      }
      return (a.apelido || a.nome || '').localeCompare(b.apelido || b.nome || '', 'pt-BR');
    });
  const cont = $('#contagem-busca'); if (cont) cont.textContent = (busca || filtroPromotor !== 'todos') ? `${ordenados.length} ${ordenados.length === 1 ? 'resultado' : 'resultados'}` : '';
  box.innerHTML = ordenados.map(p => `
    <div class="card p-4 mb-3 flex flex-col gap-2 ${semAgendaHoje(p.uid) ? 'opacity-60' : ''}" data-act="relatorio" data-uid="${esc(p.uid)}">
      <button data-act="relatorio" data-uid="${esc(p.uid)}" class="w-full text-left">
        <div class="text-white font-black italic uppercase text-sm truncate">${esc(p.apelido || p.nome || 'Promotor')}</div>
        <div class="text-[11px] mt-1">${(p.marcas || []).length ? (p.marcas || []).map((m, i) => logosMarcas()[m] ? `<img src="${logosMarcas()[m]}" alt="${esc(m)}" class="inline-block h-5 w-auto mr-2 align-middle">` : `<span style="color:${CORES_MARCA[(norm(m).length + i) % CORES_MARCA.length]}">${esc(m)}</span>`).join(' ') : '<span class="text-gray-500">Todas as marcas</span>'}</div>
      </button>
      <div class="flex items-center justify-center gap-1">
      <button data-act="fixar" data-uid="${esc(p.uid)}" class="p-2 text-amber-500 flex flex-col items-center gap-0.5" aria-label="Fixar no topo" title="Fixar no topo"><i data-lucide="pin" class="w-4 h-4"></i><span class="text-[8px] font-bold uppercase leading-none">Fixar</span></button>
      <button data-act="marcas-promotor" data-uid="${esc(p.uid)}" class="p-2 text-amber-500 flex flex-col items-center gap-0.5" aria-label="Marcas do promotor" title="Marcas do promotor"><i data-lucide="tags" class="w-4 h-4"></i><span class="text-[8px] font-bold uppercase leading-none">Marcas</span></button>
      <button data-act="renomear" data-uid="${esc(p.uid)}" class="p-2 text-amber-500 flex flex-col items-center gap-0.5" aria-label="Alterar nome" title="Alterar nome"><i data-lucide="pencil" class="w-4 h-4"></i><span class="text-[8px] font-bold uppercase leading-none">Renomear</span></button>
      <button data-act="planilha" data-uid="${esc(p.uid)}" class="p-2 text-amber-500 flex flex-col items-center gap-0.5" aria-label="Baixar planilha" title="Baixar planilha"><i data-lucide="file-spreadsheet" class="w-4 h-4"></i><span class="text-[8px] font-bold uppercase leading-none">Planilha</span></button>
      <button data-act="remover" data-uid="${esc(p.uid)}" class="p-2 text-red-500 flex flex-col items-center gap-0.5" aria-label="Remover promotor" title="Remover promotor"><i data-lucide="x" class="w-4 h-4"></i><span class="text-[8px] font-bold uppercase leading-none">Remover</span></button>
      </div>
    </div>`).join('');
  if (window.lucide) lucide.createIcons();
}

async function renomear(uid) {
  const p = promotores.find(x => x.uid === uid); if (!p) return;
  const novo = prompt('Nome do promotor nesta lista:', p.apelido || p.nome || '');
  if (novo === null) return;
  const apelido = novo.trim().slice(0, 80);
  try {
    await updateDoc(doc(db, 'vinculos', email, 'promotores', uid), { apelido });
    p.apelido = apelido; telaPrincipal();
  } catch (e) { console.error(e); alert('Não consegui alterar o nome.'); }
}

async function remover(uid) {
  const p = promotores.find(x => x.uid === uid); if (!p) return;
  if (!(await confirmarTema(`Remover ${p.apelido || p.nome} da sua lista?`))) return;
  try {
    await deleteDoc(doc(db, 'vinculos', email, 'promotores', uid));
    promotores = promotores.filter(x => x.uid !== uid); telaPrincipal();
    desfazerBox(`${p.apelido || p.nome || 'Promotor'} removido.`, async () => {
      try {
        const { uid: _uid, ...dados } = p;
        await setDoc(doc(db, 'vinculos', email, 'promotores', uid), dados);
        promotores.push(p); telaPrincipal();
      } catch (err) { console.error(err); alert('Não consegui desfazer. Convide o promotor de novo.'); }
    });
  } catch (e) { console.error(e); alert('Não consegui remover.'); }
}

// Aviso com botão Desfazer por alguns segundos
function desfazerBox(msg, fn) {
  const antigo = document.getElementById('desfazer-ag'); if (antigo) antigo.remove();
  const b = document.createElement('div');
  b.id = 'desfazer-ag';
  b.className = 'fixed left-4 right-4 bottom-6 mx-auto max-w-sm z-[120] rounded-2xl px-4 py-3 bg-gray-900 border border-amber-500/50 flex items-center justify-between gap-3';
  b.innerHTML = `<span class="text-[12px] text-gray-200">${esc(msg)}</span><button class="text-amber-500 font-black text-[11px] uppercase">Desfazer</button>`;
  b.querySelector('button').onclick = () => { b.remove(); fn(); };
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 6000);
}

// ---------- dados do promotor (somente leitura) ----------
async function dadosDo(uid) {
  if (cache[uid]) return cache[uid];
  const [lojas, visitas, produtos, vencidos] = await Promise.all([
    getDocs(collection(db, 'users', uid, 'lojas')),
    getDocs(collection(db, 'users', uid, 'visitas')),
    getDocs(collection(db, 'users', uid, 'produtos')),
    getDocs(collection(db, 'users', uid, 'vencidos')),
  ]);
  const ISO = (ts) => { const d = dataDe(ts); return d ? isoLocal(d) : null; };
  cache[uid] = {
    lojas: lojas.docs.map(d => ({ id: d.id, ...d.data() })),
    visitas: visitas.docs.map(d => ({ id: d.id, ...d.data() })),
    produtos: produtos.docs.map(d => ({ id: d.id, ...d.data(), dia: ISO(d.data().criadoEm) })),
    vencidos: vencidos.docs.map(d => ({ id: d.id, ...d.data() })),
  };
  return cache[uid];
}

// ---------- marcas da agência e filtro por marca ----------
const marcasAgencia = () => Array.isArray(perfil && perfil.marcas) ? perfil.marcas : [];

const comTimeout = (pr, ms = 10000) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error('tempo esgotado')), ms))]);
const dadosComRetry = async (uid) => {
  try { return await comTimeout(dadosFiltrados(uid)); }
  catch (e) { return await comTimeout(dadosFiltrados(uid)); }
};

// Dados do promotor só das marcas que a agência escolheu para ele
async function dadosFiltrados(uid) {
  const d = await dadosDo(uid);
  const p = promotores.find(x => x.uid === uid);
  const sel = ((p && p.marcas) || []).map(norm).filter(Boolean);
  if (!sel.length) return { ...d, semFiltro: true };
  const lojas = d.lojas.filter(l => (l.marcas || []).some(m => sel.includes(norm(m.nome))));
  const lojaIds = new Set(lojas.map(l => l.id));
  const daMarca = (x) => { const m = norm(x.marcaNome || x.marca); return m ? sel.includes(m) : lojaIds.has(x.lojaId); };
  return {
    lojas,
    visitas: d.visitas.filter(v => lojaIds.has(v.lojaId)),
    produtos: d.produtos.filter(daMarca),
    vencidos: d.vencidos.filter(daMarca),
    semFiltro: false,
  };
}

function telaMarcasAgencia(msg = '') {
  salvarAnterior('marcas-agencia');
  $('#topo').classList.remove('hidden');
  $('#titulo').textContent = 'Marcas';
  const lista = marcasAgencia();
  tela(`
    <button data-act="voltar" class="text-amber-500 text-[11px] font-black uppercase mb-3">← Promotores</button>
    <p class="text-gray-500 text-xs mb-4">Cadastre as marcas que a agência representa. Depois, escolha quais marcas cada promotor atende.</p>
    ${erroBox(msg)}
    <div class="card p-4 mb-4">
      ${lista.length ? lista.map(m => `<div class="flex items-center justify-between py-2 border-b border-gray-800 last:border-0"><span class="text-white text-sm font-bold">${esc(m)}</span><div class="flex items-center gap-3">${logosMarcas()[m] ? `<img src="${logosMarcas()[m]}" alt="" class="h-8 w-auto">` : ''}<button data-act="logo-marca" data-nome="${esc(m)}" class="text-amber-500 text-[10px] font-black uppercase">Logo</button><button data-act="rem-marca" data-nome="${esc(m)}" class="text-red-500 text-[10px] font-black uppercase">Remover</button></div></div>`).join('') : '<div class="text-gray-500 text-xs">Nenhuma marca ainda.</div>'}
    </div>
    <form id="f-marca" class="flex gap-2">
      <input name="nome" class="campo" placeholder="Nome da marca" maxlength="60" required>
      <button class="btn-line" style="width:auto;padding:14px 18px">Adicionar</button>
    </form>`);
  ligarForm('f-marca', adicionarMarca);
}

async function adicionarMarca(e) {
  e.preventDefault();
  const nome = String(new FormData(e.target).get('nome') || '').trim().slice(0, 60);
  if (!nome) return telaMarcasAgencia('Digite o nome da marca.');
  const lista = marcasAgencia();
  if (lista.some(m => norm(m) === norm(nome))) return telaMarcasAgencia('Essa marca já está cadastrada.');
  await salvarMarcasAgencia([...lista, nome]);
}

async function salvarMarcasAgencia(nova) {
  try {
    await updateDoc(doc(db, 'agencias', user.uid), { marcas: nova });
    perfil.marcas = nova;
    telaMarcasAgencia();
  } catch (err) { console.error(err); telaMarcasAgencia('Não foi possível salvar. Verifique a internet e tente de novo.'); }
}

function telaMarcasPromotor(uid, msg = '') {
  const p = promotores.find(x => x.uid === uid); if (!p) return telaPrincipal();
  salvarAnterior('marcas-promotor');
  $('#topo').classList.remove('hidden');
  $('#titulo').textContent = 'Marcas do promotor';
  const lista = marcasAgencia(), atuais = p.marcas || [];
  tela(`
    <button data-act="voltar" class="text-amber-500 text-[11px] font-black uppercase mb-3">← Promotores</button>
    <div class="text-white font-black italic uppercase text-lg mb-1">${esc(p.apelido || p.nome || 'Promotor')}</div>
    <p class="text-gray-500 text-xs mb-4">Marque só as marcas que este promotor atende para a sua agência. Os relatórios mostram apenas essas marcas.</p>
    ${erroBox(msg)}
    ${lista.length ? `<form id="f-marcas-p" class="space-y-3">
      <div class="card p-4">${lista.map(m => `<label class="flex items-center gap-3 py-2 border-b border-gray-800 last:border-0 text-gray-200 text-sm"><input type="checkbox" name="m" value="${esc(m)}" ${atuais.includes(m) ? 'checked' : ''} class="w-5 h-5 accent-amber-500"> ${esc(m)}</label>`).join('')}</div>
      <button class="btn">Salvar marcas</button>
    </form>` : `<div class="card p-4 text-gray-400 text-sm mb-3">Cadastre antes as marcas da agência.</div>
      <button data-act="marcas-agencia" class="btn-line">Cadastrar marcas</button>`}`);
  ligarForm('f-marcas-p', (e) => salvarMarcasPromotor(e, uid));
}

async function salvarMarcasPromotor(e, uid) {
  e.preventDefault();
  const sel = new FormData(e.target).getAll('m').map(String);
  if (!sel.length) return telaMarcasPromotor(uid, 'Escolha pelo menos uma marca.');
  const p = promotores.find(x => x.uid === uid); if (!p) return;
  try {
    await updateDoc(doc(db, 'vinculos', email, 'promotores', uid), { marcas: sel });
    p.marcas = sel;
    telaPrincipal();
  } catch (err) { console.error(err); telaMarcasPromotor(uid, 'Não foi possível salvar. Verifique a internet e tente de novo.'); }
}

// Pesquisa por voz (navegador)
function iniciarVoz() {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R) return alert('Seu navegador não tem pesquisa por voz. Digite o nome.');
  const r = new R();
  r.lang = 'pt-BR'; r.interimResults = false;
  r.onresult = (e) => {
    busca = String(e.results[0][0].transcript || '').replace(/[.!?]+$/, '').trim();
    const campo = $('#busca'); if (campo) campo.value = busca;
    renderListaPromotores();
  };
  r.onerror = () => alert('Não consegui ouvir. Tente de novo.');
  r.start();
}

// ---------- convites enviados (dentro de Configurações) ----------
function telaConvites() {
  salvarAnterior('convites');
  $('#topo').classList.remove('hidden');
  $('#titulo').textContent = 'Convites';
  const agora = new Date();
  const linhasConvites = [...convites].sort((x, y) => (x.status === 'aceito' ? 1 : 0) - (y.status === 'aceito' ? 1 : 0)).map(c => {
    const exp = dataDe(c.expiraEm);
    const expirado = c.status === 'pendente' && exp && exp < agora;
    const st = expirado ? 'expirado' : c.status;
    const cor = st === 'aceito' ? 'text-green-400' : (st === 'pendente' ? 'text-amber-500' : 'text-red-400');
    const diasTxt = st === 'pendente' && exp ? `<span class="text-[10px] text-gray-500 ml-2">${Math.max(0, Math.ceil((exp - agora) / 86400000))} dias</span>` : '';
    if (c.tipo === 'whatsapp') {
      return `<div class="flex items-center justify-between py-2 border-b border-gray-800 last:border-0">
      <span class="text-gray-200 text-sm">${esc(c.promotorNome || 'Promotor')} <span class="text-gray-500 text-xs">· ${esc(foneBR(c.telefone))}</span></span>
      <span class="text-[10px] font-black uppercase ${cor}">${esc(st)}</span>${diasTxt}${st === 'pendente' ? `<button data-act="compartilhar-convite" data-codigo="${esc(c.codigo)}" class="ml-2 text-green-400 text-[10px] font-black uppercase">Compartilhar</button>` : ''}<button data-act="remover-convite" data-codigo="${esc(c.codigo)}" class="ml-2 text-red-500 text-[10px] font-black uppercase">Remover</button></div>`;
    }
    return `<div class="flex items-center justify-between py-2 border-b border-gray-800 last:border-0">
      <span class="text-gray-200 text-sm">${esc(c.promotorEmail)}</span>
      <span class="text-[10px] font-black uppercase ${cor}">${esc(st)}</span>${diasTxt}${st === 'expirado' ? `<button data-act="reenviar-convite" data-email="${esc(c.promotorEmail)}" class="ml-2 text-amber-500 text-[10px] font-black uppercase">Reenviar</button>` : ''}${st === 'pendente' ? `<button data-act="remover-convite" data-email="${esc(c.promotorEmail)}" class="ml-2 text-red-500 text-[10px] font-black uppercase">Remover</button>` : ''}</div>`;
  }).join('');
  tela(`
    <button data-act="config" class="text-amber-500 text-[11px] font-black uppercase mb-3">← Configurações</button>
    <div class="card p-4 mb-4">
      <div class="flex items-center justify-between mb-2">
        <div class="text-[9px] text-gray-500 font-black uppercase">Convites enviados</div>
        <button data-act="novo-convite" class="text-amber-500 text-[10px] font-black uppercase">+ Convidar</button>
      </div>
      ${linhasConvites || '<div class="text-gray-500 text-xs">Nenhum convite enviado.</div>'}
    </div>`);
}

// ---------- apoio: dias, ranking, marcas e PDF ----------
let ultimoResumo = null;
let janelaRanking = 7;
// Pontualidade na janela: % das lojas previstas visitadas no próprio dia (sem adiar)
function pontualidadeDias(arr) {
  const po = arr.reduce((t, s) => t + (s.previstasOrig || 0), 0), nd = arr.reduce((t, s) => t + (s.noDia || 0), 0);
  return po ? Math.round(nd / po * 100) : 0;
}

// Visitas previstas e feitas dos últimos n dias
function resumoDias(d, n) {
  const hoje = new Date(), out = [];
  for (let k = n - 1; k >= 0; k--) {
    const dt = new Date(hoje); dt.setDate(hoje.getDate() - k);
    const iso = isoLocal(dt), w = dt.getDay();
    const previstas = new Set([
      ...d.lojas.filter(l => diasDaLoja(l).includes(w) && !d.visitas.some(v => v.lojaId === l.id && v.data === iso && v.adiadaPara)).map(l => l.id),
      ...d.visitas.filter(v => v.extra && v.data === iso).map(v => v.lojaId),
    ]).size;
    const feitas = new Set(d.visitas.filter(v => v.data === iso && !v.semVisita && !v.extra).map(v => v.lojaId)).size;
    const previstasOrig = new Set(d.lojas.filter(l => diasDaLoja(l).includes(w)).map(l => l.id)).size;
    const noDia = new Set(d.visitas.filter(v => v.data === iso && !v.semVisita && !v.extra && d.lojas.some(l => l.id === v.lojaId && diasDaLoja(l).includes(w))).map(v => v.lojaId)).size;
    out.push({ iso, previstas, feitas, previstasOrig, noDia });
  }
  return out;
}

// Ranking por percentual de cumprimento na janela (7/30/90 dias) + pontualidade
function rankingDe(ordenados, dias = janelaRanking) {
  const campos = dias === 30 ? ['mesF', 'mesP', 'pont30'] : dias === 90 ? ['triF', 'triP', 'pont90'] : ['semF', 'semP', 'pont7'];
  return ordenados.filter(l => l.ok).map(l => ({
    nome: l.p.apelido || l.p.nome || 'Promotor',
    f: l[campos[0]] || 0, p: l[campos[1]] || 0,
    pont: l[campos[2]] || 0,
    pct: l[campos[1]] ? Math.round((l[campos[0]] || 0) / l[campos[1]] * 100) : 0,
  })).sort((x, y) => y.pct - x.pct || y.f - x.f);
}

// Vencidos retirados por marca e mês (últimos 6 meses)
function motivosSemana(d) {
  const hoje = isoLocal(new Date()), ini = isoLocal(new Date(Date.now() - 6 * 86400000));
  return d.visitas.filter(v => v.semVisita && !v.adiadaPara && v.data >= ini && v.data <= hoje)
    .sort((x, y) => y.data.localeCompare(x.data))
    .map(v => ({ data: v.data, loja: v.lojaNome || '', motivo: v.motivo || '' }));
}

function vencidosPorMarcaHtml(d) {
  const mapa = {};
  d.vencidos.forEach(v => {
    const marca = String(v.marcaNome || v.marca || 'Sem marca').trim();
    const mes = String(v.dataRetirada || '').slice(0, 7);
    if (!mes) return;
    mapa[marca] = mapa[marca] || {};
    mapa[marca][mes] = (mapa[marca][mes] || 0) + (Number(v.qtd) || 0);
  });
  const marcas = Object.keys(mapa).sort((x, y) => x.localeCompare(y, 'pt-BR'));
  if (!marcas.length) return '<div class="text-gray-500 text-xs">Nenhum vencido retirado ainda.</div>';
  return marcas.map(m => {
    const meses = Object.entries(mapa[m]).sort((x, y) => y[0].localeCompare(x[0])).slice(0, 6);
    return `<div class="mb-3"><div class="text-amber-500 font-black uppercase text-sm mb-1">${esc(m)}</div>
      ${meses.map(([mes, q]) => `<div class="flex justify-between text-xs py-1 border-b border-gray-800 last:border-0"><span class="text-gray-400">${esc(mes.split('-').reverse().join('/'))}</span><span class="text-gray-200 font-bold">${q} un.</span></div>`).join('')}
    </div>`;
  }).join('');
}

async function reenviarConvite(pe) {
  const agora = new Date(), expira = new Date(agora.getTime() + 15 * 86400000);
  try {
    await setDoc(doc(db, 'convites', pe, 'pedidos', user.uid), {
      agenciaUid: user.uid, agenciaNome: perfil.nome, agenciaEmail: email, promotorEmail: pe,
      status: 'pendente', criadoEm: agora, expiraEm: expira,
    });
    await setDoc(doc(db, 'agencias', user.uid, 'convites', pe), { promotorEmail: pe, status: 'pendente', criadoEm: agora, expiraEm: expira });
    await carregarConvites();
    telaConvites();
  } catch (err) { console.error(err); alert('Não consegui reenviar o convite. Tente de novo.'); }
}

async function removerConvite(pe, codigo) {
  if (codigo) {
    const c = convites.find(x => x.codigo === codigo);
    if (!(await confirmarTema(`Remover o convite por WhatsApp para ${c ? c.promotorNome : codigo}?`))) return;
    try {
      await deleteDoc(doc(db, 'convitesLink', codigo));
      await deleteDoc(doc(db, 'agencias', user.uid, 'convites', codigo));
      if (ultimoConviteLink && ultimoConviteLink.codigo === codigo) ultimoConviteLink = null;
      await carregarConvites();
      telaConvites();
    } catch (err) { console.error(err); alert('Não consegui remover o convite.' + (err && err.code ? ' Código: ' + err.code : '')); }
    return;
  }
  if (!(await confirmarTema(`Remover o convite enviado para ${pe}?`))) return;
  try {
    await deleteDoc(doc(db, 'convites', pe, 'pedidos', user.uid));
    await deleteDoc(doc(db, 'agencias', user.uid, 'convites', pe));
    await carregarConvites();
    telaConvites();
  } catch (err) { console.error(err); alert('Não consegui remover o convite.'); }
}

function imprimirEquipe() {
  if (!ultimoResumo) return alert('Aguarde o carregamento da equipe.');
  const { hoje, ordenados } = ultimoResumo;
  const ok = ordenados.filter(l => l.ok);
  const T = ok.reduce((t, l) => ({ f: t.f + l.feitas, p: t.p + l.previstas, s: t.s + l.semVisita, a: t.a + l.adiadas, u: t.u + l.saidas }), { f: 0, p: 0, s: 0, a: 0, u: 0 });
  const linhas = ok.map(l => `<tr><td>${esc(l.p.apelido || l.p.nome || 'Promotor')}</td><td style="text-align:center">${l.feitas} / ${l.previstas}</td><td style="text-align:center">${l.semVisita}</td><td style="text-align:center">${l.adiadas}</td><td style="text-align:right">${l.saidas} un.</td></tr>`).join('');
  const rank = rankingDe(ordenados, janelaRanking).map((r, i) => `<tr><td>${i + 1}º ${esc(r.nome)}</td><td style="text-align:center">${r.f} de ${r.p}</td><td style="text-align:center">${r.pont}%</td><td style="text-align:right">${r.pct}%</td></tr>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Equipe ${dataBR(hoje)}</title>
    <style>body{font-family:Arial,sans-serif;color:#111;padding:20px}h1{font-size:18px;margin:0 0 4px;color:#b45309}h2{font-size:13px;margin:22px 0 6px;color:#b45309;text-transform:uppercase}
    p{font-size:12px;color:#555;margin:0}table{width:100%;border-collapse:collapse;font-size:12px;margin-top:8px}th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left}
    th{background:#f59e0b;color:#111;font-size:11px;text-transform:uppercase}tfoot td{border-top:2px solid #f59e0b;font-weight:bold;background:#fef3c7}</style></head><body>
    <h1>Equipe hoje · ${dataBR(hoje)}</h1><p>${esc(perfil && perfil.nome ? perfil.nome : 'Agência')}</p>
    <table><thead><tr><th>Promotor</th><th style="text-align:center">Visitas</th><th style="text-align:center">Sem visita</th><th style="text-align:center">Adiadas</th><th style="text-align:right">Retirado</th></tr></thead>
    <tbody>${linhas || '<tr><td colspan="5">Nenhum promotor.</td></tr>'}</tbody>
    <tfoot><tr><td>Total</td><td style="text-align:center">${T.f} / ${T.p}</td><td style="text-align:center">${T.s}</td><td style="text-align:center">${T.a}</td><td style="text-align:right">${T.u} un.</td></tr></tfoot></table>
    <h2>Ranking · últimos ${janelaRanking} dias</h2>
    <table><thead><tr><th>Promotor</th><th style="text-align:center">Visitas</th><th style="text-align:center">Pontualidade</th><th style="text-align:right">Cumprimento</th></tr></thead><tbody>${rank || '<tr><td colspan="4">Sem dados.</td></tr>'}</tbody></table>
    </body></html>`;
  const j = window.open('', '_blank');
  if (!j) return alert('Permita abrir janelas para gerar o PDF.');
  j.document.write(html); j.document.close(); j.focus(); setTimeout(() => j.print(), 300);
}

// ---------- notificações no celular ----------
// Com o app aberto, o Firebase entrega o aviso ao próprio app: mostramos a notificação do celular aqui.
let avisosOuvidos = false;
async function ouvirAvisos() {
  if (avisosOuvidos || !(await isSupported()) || Notification.permission !== 'granted') return;
  avisosOuvidos = true;
  onMessage(getMessaging(getApp()), (payload) => {
    const n = payload.notification || {};
    navigator.serviceWorker.getRegistration().then(reg => {
      if (reg) reg.showNotification(n.title || 'Agência', { body: n.body || '', icon: 'icon-192.png', data: { url: '/' } });
    });
  });
}
ouvirAvisos().catch(() => {});

// Registra (ou renova) o token deste aparelho para receber as notificações
async function registrarTokenNotificacao() {
  const reg = await navigator.serviceWorker.register('firebase-messaging-sw.js');
  await navigator.serviceWorker.ready;
  const token = await getToken(getMessaging(getApp()), { vapidKey: window.FCM_VAPID_KEY, serviceWorkerRegistration: reg });
  if (!token) throw new Error('sem token');
  await updateDoc(doc(db, 'agencias', user.uid), { fcmTokens: arrayUnion(token) });
}

// Ao abrir o app, se a permissão já estiver liberada, renova o registro deste
// aparelho em silêncio (o token pode ter mudado e o antigo para de receber).
// Sem alertas e sem pedir permissão de novo; erro só vai para o console.
async function renovarTokenNotificacao() {
  try {
    if (!user || !('Notification' in window) || Notification.permission !== 'granted') return;
    if (!(await isSupported())) return;
    await registrarTokenNotificacao();
    ouvirAvisos().catch(() => {});
  } catch (e) { console.warn('renovar notificações:', e); }
}

async function ativarNotificacoes() {
  try {
    if (!(await isSupported())) return alert('Este aparelho não aceita notificações.');
    const permissao = await Notification.requestPermission();
    if (permissao !== 'granted') return alert('Permissão negada. Libere as notificações deste site nas configurações do navegador.');
    await registrarTokenNotificacao();
    avisosOuvidos = false; ouvirAvisos().catch(() => {});
    telaPrincipal();
    alert('Notificações ativadas neste aparelho.');
  } catch (err) { console.error(err); alert('Não consegui ativar as notificações. Detalhe: ' + (err.code || err.message || err)); }
}

// ---------- solicitações de aprovação (sem visita, adiar, dias de visita) ----------
let solicitacoesAg = [];
let unsubSol = null;
function ouvirSolicitacoes() {
  if (unsubSol || !email) return;
  unsubSol = onSnapshot(query(collection(db, 'solicitacoes'), where('aprovadores', 'array-contains', email)), (snap) => {
    solicitacoesAg = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => s.status === 'pendente');
    if ($('#titulo').textContent === 'Promotores') telaPrincipal();
    else if ($('#titulo').textContent === 'Solicitações') telaSolicitacoes();
  }, (e) => console.warn('solicitacoes:', e));
}

let ordemSol = 'data';
let buscaSol = '';
function tempoEspera(s) {
  const dt = s.criadoEm && s.criadoEm.toDate ? s.criadoEm.toDate() : null;
  if (!dt) return '';
  const min = Math.round((Date.now() - dt.getTime()) / 60000);
  if (min < 60) return `há ${min} min`;
  if (min < 1440) return `há ${Math.round(min / 60)} h`;
  return `há ${Math.round(min / 1440)} dia(s)`;
}
function telaSolicitacoes() {
  salvarAnterior('solicitacoes');
  telaAtual = 'solicitacoes';
  $('#topo').classList.remove('hidden');
  $('#titulo').textContent = 'Solicitações';
  const ordenadas = [...solicitacoesAg].filter(s => norm(s.lojaNome).includes(norm(buscaSol))).sort((x, y) => ordemSol === 'promotor'
    ? (x.promotorNome || '').localeCompare(y.promotorNome || '', 'pt-BR')
    : ((y.criadoEm && y.criadoEm.toMillis ? y.criadoEm.toMillis() : 0) - (x.criadoEm && x.criadoEm.toMillis ? x.criadoEm.toMillis() : 0)));
  const tipos = { sem_visita: 'Sem visita hoje', adiar: 'Adiar visita', dias: 'Dias de visita' };
  const diasNomes = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const detalhe = (s) => {
    const pl = s.payload || {};
    if (s.tipo === 'sem_visita') return `${pl.data ? dataBR(pl.data) : ''}${pl.hora ? ' às ' + esc(pl.hora) : ''}<br><b class="text-gray-100">${esc(pl.motivo || 'Sem motivo informado')}</b>`;
    if (s.tipo === 'adiar') return `De ${dataBR(pl.de)} para <b class="text-gray-100">${dataBR(pl.para)}</b>`;
    return `Dias: <b class="text-gray-100">${(pl.dias || []).map(d => diasNomes[d]).join(', ') || 'nenhum'}</b>`;
  };
  const lista = ordenadas.map(s => `<div class="card p-4 mb-3">
      <div class="text-[9px] text-gray-500 font-black uppercase">${esc(s.promotorNome || 'Promotor')} · ${tipos[s.tipo] || esc(s.tipo)} · ${tempoEspera(s)}</div>
      <div class="text-white font-black italic uppercase text-sm mt-1">${esc(s.lojaNome || 'Loja')}</div>
      <div class="text-gray-400 text-xs mt-1">${detalhe(s)}</div>
      <div class="flex gap-2 mt-3">
        <button data-act="sol-recusar" data-id="${esc(s.id)}" class="flex-1 py-2 rounded-xl border border-red-900/60 text-red-500 text-[10px] font-black uppercase">Recusar</button>
        <button data-act="sol-aprovar" data-id="${esc(s.id)}" class="flex-1 py-2 rounded-xl bg-amber-500 text-black text-[10px] font-black uppercase">Aprovar</button>
      </div>
    </div>`).join('');
  tela(`<button data-act="voltar" class="text-amber-500 text-[11px] font-black uppercase mb-3">← Promotores</button>
    <p class="text-[11px] text-gray-400 mb-2">${solicitacoesAg.filter(s => s.tipo === 'sem_visita').length} sem visita · ${solicitacoesAg.filter(s => s.tipo === 'adiar').length} adiar · ${solicitacoesAg.filter(s => s.tipo === 'dias').length} dias de visita</p>
    ${solicitacoesAg.length > 1 ? `<button data-act="sol-aprovar-todas" class="w-full py-3 mb-3 rounded-xl bg-amber-500 text-black text-[10px] font-black uppercase">Aprovar todas (${solicitacoesAg.length})</button>` : ''}
    <input id="busca-sol" class="campo mb-3" placeholder="Pesquisar pela loja" value="${esc(buscaSol)}">
    <div class="flex gap-2 mb-3">${[['data', 'Mais recentes'], ['promotor', 'Por promotor']].map(([o, t]) => `<button data-act="sol-ordem" data-o="${o}" class="px-3 py-2 rounded-xl text-[10px] font-black uppercase border ${ordemSol === o ? 'bg-amber-500 text-black border-amber-500' : 'border-gray-700 text-gray-400'}">${t}</button>`).join('')}</div>
    ${lista || '<p class="text-gray-500 text-sm">Nenhuma solicitação pendente.</p>'}`);
}

async function responderSolicitacao(id, status) {
  try {
    await updateDoc(doc(db, 'solicitacoes', id), { status, respondidoEm: new Date(), respondidoPor: email });
    solicitacoesAg = solicitacoesAg.filter(x => x.id !== id);
    telaSolicitacoes();
  } catch (err) { console.error(err); alert('Não consegui responder agora. Tente de novo.'); }
}

// ---------- logos das marcas ----------
const logosMarcas = () => (perfil && perfil.logosMarcas) || {};
function imagemParaLogo(arquivo) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const max = 160, k = Math.min(max / img.width, max / img.height, 1);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/webp', 0.8));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(arquivo);
  });
}
function escolherLogoMarca(nome) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = async () => {
    const f = inp.files && inp.files[0]; if (!f) return;
    try {
      const url = await imagemParaLogo(f);
      if (url.length > 150000) return alert('A imagem ficou grande demais. Use uma logo mais simples.');
      const novo = { ...logosMarcas(), [nome]: url };
      await updateDoc(doc(db, 'agencias', user.uid), { logosMarcas: novo });
      perfil.logosMarcas = novo;
      telaMarcasAgencia();
    } catch (err) { console.error(err); alert('Não foi possível salvar a logo. Tente de novo.'); }
  };
  inp.click();
}

// ---------- presença: quem está com o app aberto (último sinal nos últimos 3 min) ----------
let presencas = {};
let presencaOuvida = false;
function ouvirPresenca() {
  if (presencaOuvida) return;
  presencaOuvida = true;
  onSnapshot(collection(db, 'presenca'), (snap) => {
    presencas = {};
    snap.docs.forEach(d => { const t = d.data().ultimo; presencas[d.id] = t && t.toMillis ? t.toMillis() : 0; });
    atualizarOnline();
  }, (e) => console.warn('presenca:', e));
  setInterval(atualizarOnline, 30000);
}
function contarOnline() {
  const limite = Date.now() - 3 * 60 * 1000;
  return promotores.filter(p => (presencas[p.uid] || 0) >= limite).length;
}
function atualizarOnline() {
  const el = $('#contagem-equipe');
  if (el) el.innerHTML = `Promotores cadastrados: <b class="text-gray-200">${promotores.length}</b> <span class="text-gray-600">|</span> Online: <b class="text-amber-500">${contarOnline()}</b>`;
}

// ---------- apoio da tela principal ----------
const fixados = () => { try { return JSON.parse(localStorage.getItem('agencia_fixados') || '[]'); } catch (e) { return []; } };
function alternarFixado(uid) {
  const lista = fixados();
  const nova = lista.includes(uid) ? lista.filter(x => x !== uid) : [...lista, uid];
  localStorage.setItem('agencia_fixados', JSON.stringify(nova));
  telaPrincipal();
}
function painelFiltrosHtml() {
  const chip = (act, attr, valor, rotulo, ativo) => `<button data-act="${act}" data-${attr}="${valor}" class="px-3 py-2 rounded-xl text-[10px] font-black uppercase border ${ativo ? 'bg-amber-500 text-black border-amber-500' : 'border-gray-700 text-gray-400'}">${rotulo}</button>`;
  return `<div class="card p-4 mb-4">
    <div class="text-[9px] text-gray-500 font-black uppercase mb-2">Ordenar por</div>
    <div class="flex gap-2 flex-wrap mb-4">${[['nome', 'Nome'], ['visitas', 'Mais visitas'], ['pendencias', 'Mais pendências']].map(([o, t]) => chip('ordem-prom', 'o', o, t, ordemPromotores === o)).join('')}</div>
    <div class="text-[9px] text-gray-500 font-black uppercase mb-2">Mostrar</div>
    <div class="flex gap-2 flex-wrap">${[['todos', 'Todos'], ['pendentes', 'Com visitas pendentes'], ['semvisita', 'Sem visita hoje']].map(([f, t]) => chip('filtro-prom', 'f', f, t, filtroPromotor === f)).join('')}</div>
  </div>`;
}
function pendenciaDe(uid) {
  const l = ultimoResumo && ultimoResumo.ordenados.find(x => x.p.uid === uid);
  if (!l || !l.ok) return { feitas: 0, pendentes: 0, icone: null };
  const resolvidas = l.feitas + l.semVisita + l.adiadas;
  const pendentes = Math.max(0, l.previstas - resolvidas);
  const icone = l.previstas === 0 ? 'minus-circle' : (pendentes === 0 ? 'check-circle' : (l.feitas === 0 && l.semVisita === 0 ? 'alert-triangle' : 'clock'));
  return { feitas: l.feitas, pendentes, icone };
}
function semPendencias() {
  if (!ultimoResumo) return false;
  const ok = ultimoResumo.ordenados.filter(l => l.ok && l.previstas > 0);
  return ok.length > 0 && ok.every(l => l.feitas + l.semVisita + l.adiadas >= l.previstas);
}
const CORES_MARCA = ['#f59e0b', '#38bdf8', '#4ade80', '#f472b6', '#a78bfa'];
const semAgendaHoje = (uid) => !!(ultimoResumo && ultimoResumo.ordenados.some(l => l.p.uid === uid && l.ok && l.previstas === 0 && l.adiadas === 0));
function passaFiltro(p) {
  if (filtroPromotor === 'todos' || !ultimoResumo) return true;
  const l = ultimoResumo.ordenados.find(x => x.p.uid === p.uid);
  if (!l || !l.ok || (l.previstas === 0 && l.adiadas === 0)) return false;
  const resolvidas = l.feitas + l.semVisita + l.adiadas;
  if (filtroPromotor === 'pendentes') return resolvidas < l.previstas;
  if (filtroPromotor === 'semvisita') return l.feitas === 0 && l.semVisita === 0 && l.adiadas === 0;
  return true;
}
function barraCumprimento() {
  if (!ultimoResumo) return '';
  const ok = ultimoResumo.ordenados.filter(l => l.ok);
  const previstas = ok.reduce((t, l) => t + l.previstas, 0);
  if (!previstas) return '';
  const resolvidas = ok.reduce((t, l) => t + l.feitas + l.semVisita + l.adiadas, 0);
  const pct = Math.min(100, Math.round(resolvidas / previstas * 100));
  return `<div class="card p-3 mb-4"><div class="flex justify-between text-[10px] font-black uppercase text-gray-400 mb-2"><span>Cumprimento da equipe hoje</span><span class="text-amber-500">${pct}%</span></div><div class="h-2 rounded bg-gray-800 overflow-hidden"><div class="h-2 bg-amber-500" style="width:${pct}%"></div></div></div>`;
}

// Reenvia todos os convites expirados de uma vez
async function reenviarExpirados() {
  const agora = new Date();
  const exp = convites.filter(c => c.tipo !== 'whatsapp' && c.status === 'pendente' && dataDe(c.expiraEm) && dataDe(c.expiraEm) < agora);
  if (!exp.length) return alert('Não há convites expirados.');
  const novoFim = new Date(agora.getTime() + 15 * 86400000);
  try {
    for (const c of exp) {
      const pe = c.promotorEmail;
      await setDoc(doc(db, 'convites', pe, 'pedidos', user.uid), { agenciaUid: user.uid, agenciaNome: perfil.nome, agenciaEmail: email, promotorEmail: pe, status: 'pendente', criadoEm: agora, expiraEm: novoFim });
      await setDoc(doc(db, 'agencias', user.uid, 'convites', pe), { promotorEmail: pe, status: 'pendente', criadoEm: agora, expiraEm: novoFim });
    }
    await carregarConvites();
    telaConvites();
    alert(`${exp.length} convite(s) reenviado(s).`);
  } catch (err) { console.error(err); alert('Não foi possível reenviar agora. Verifique a internet.'); }
}

// Nome exibido no cabeçalho (não altera o nome cadastrado)
async function salvarNomeExibido(e) {
  e.preventDefault();
  const nome = String(new FormData(e.target).get('nome') || '').trim().slice(0, 40);
  if (!nome) return alert('Digite um nome.');
  try {
    await updateDoc(doc(db, 'agencias', user.uid), { nomeExibido: nome });
    perfil.nomeExibido = nome;
    alert('Nome salvo.');
  } catch (err) { console.error(err); alert('Não foi possível salvar o nome. Verifique a internet.'); }
}

// Aprova todas as solicitações pendentes de uma vez
async function aprovarTodas() {
  const lista = [...solicitacoesAg];
  if (!lista.length) return alert('Não há solicitações pendentes.');
  if (!(await confirmarTema(`Aprovar ${lista.length} solicitação(ões)?`))) return;
  try {
    for (const s of lista) {
      await updateDoc(doc(db, 'solicitacoes', s.id), { status: 'aprovada', respondidoEm: new Date(), respondidoPor: email });
    }
    solicitacoesAg = [];
    telaSolicitacoes();
  } catch (err) { console.error(err); alert('Não foi possível aprovar todas. Verifique a internet.'); }
}

// ---------- conta: senha, compartilhar e excluir ----------
async function resetSenha(endereco) {
  if (!endereco) return alert('Não encontrei o e-mail da conta.');
  try {
    await sendPasswordResetEmail(auth, endereco);
    alert('Enviamos o link para trocar a senha. Confira o e-mail (e a caixa de spam).');
  } catch (err) { console.error(err); alert('Não consegui enviar o link agora. Tente de novo.'); }
}

function esqueciSenha() {
  const campo = document.querySelector('#f-entrar input[name="email"]');
  const endereco = campo ? campo.value.trim() : '';
  if (!endereco) return alert('Digite seu e-mail no campo acima e toque em "Esqueci a senha" de novo.');
  resetSenha(endereco);
}

async function compartilharResumo() {
  if (!ultimoResumo) return alert('Aguarde o carregamento da equipe.');
  const { hoje, ordenados } = ultimoResumo;
  const linhas = ordenados.map(l => {
    const nome = l.p.apelido || l.p.nome || 'Promotor';
    return l.ok ? `• ${nome}: ${l.feitas} de ${l.previstas} visitas, ${l.semVisita} sem visita, ${l.adiadas} adiada(s), ${l.saidas} un. retiradas` : `• ${nome}: erro ao carregar`;
  });
  const texto = `Equipe hoje · ${dataBR(hoje)}\n${linhas.join('\n')}`;
  try {
    if (navigator.share) await navigator.share({ text: texto });
    else { await navigator.clipboard.writeText(texto); alert('Resumo copiado.'); }
  } catch (err) { if (err.name !== 'AbortError') alert('Não consegui compartilhar.'); }
}

async function excluirConta() {
  if (!(await confirmarTema('Excluir sua conta da agência? Os convites e os vínculos com os promotores serão apagados. Essa ação não pode ser desfeita.'))) return;
  try {
    const conv = await getDocs(collection(db, 'agencias', user.uid, 'convites'));
    for (const c of conv.docs) {
      await deleteDoc(doc(db, 'convites', c.id, 'pedidos', user.uid)).catch(() => {});
      if (c.data().tipo === 'whatsapp') await deleteDoc(doc(db, 'convitesLink', c.id)).catch(() => {});
      await deleteDoc(c.ref).catch(() => {});
    }
    const vinc = await getDocs(collection(db, 'vinculos', email, 'promotores'));
    for (const v of vinc.docs) await deleteDoc(v.ref).catch(() => {});
    await deleteDoc(doc(db, 'agencias', user.uid));
    cache = {};
    await deleteUser(user);
  } catch (err) {
    console.error(err);
    alert(err.code === 'auth/requires-recent-login'
      ? 'Por segurança, saia da conta, entre de novo e tente excluir outra vez.'
      : 'Não consegui excluir agora. Tente de novo.');
  }
}

// ---------- tutorial de primeiro acesso ----------
const TUTORIAL = [
  ['Convide seus promotores', 'Em Configurações, abra Convites enviados e informe o e-mail de cada promotor. Ele recebe o convite no app.'],
  ['Escolha as marcas de cada um', 'Cadastre as marcas da agência e, em cada promotor, marque só as que ele atende para você.'],
  ['Acompanhe a equipe', 'A tela inicial mostra os promotores. Em Configurações, veja a Equipe hoje, o ranking e o PDF.'],
];
function mostrarTutorial() {
  if (document.getElementById('tutorial-ag') || !user) return;
  let i = 0;
  const ov = document.createElement('div');
  ov.id = 'tutorial-ag';
  ov.className = 'fixed inset-0 z-[130] bg-black/95 flex items-center justify-center p-6';
  const fechar = () => { localStorage.setItem('agencia_tutorial_visto_' + user.uid, '1'); ov.remove(); };
  const desenha = () => {
    const [t, s] = TUTORIAL[i], ultimo = i === TUTORIAL.length - 1;
    ov.innerHTML = `<div class="w-full max-w-sm card p-6 text-center">
      <div class="text-[9px] text-gray-500 font-black uppercase mb-2">${i + 1} de ${TUTORIAL.length}</div>
      <div class="text-amber-500 font-black italic uppercase text-xl mb-3">${t}</div>
      <p class="text-gray-300 text-sm mb-6">${s}</p>
      <button id="tut-prox" class="btn">${ultimo ? 'Começar' : 'Próximo'}</button>
      <button id="tut-pular" class="text-gray-500 text-xs font-black uppercase mt-4">Pular</button>
    </div>`;
    ov.querySelector('#tut-prox').onclick = () => { if (ultimo) fechar(); else { i++; desenha(); } };
    ov.querySelector('#tut-pular').onclick = fechar;
  };
  desenha();
  document.body.appendChild(ov);
}

// ---------- configurações e equipe de hoje ----------
let configSub = '';
function telaConfig(sub) {
  salvarAnterior('config');
  if (sub !== undefined) configSub = sub;
  telaAtual = 'config';
  $('#topo').classList.remove('hidden');
  $('#titulo').textContent = 'Configurações';
  const grande = localStorage.getItem('agencia_texto_grande') === '1';
  const contraste = localStorage.getItem('agencia_contraste') === '1';
  const compacta = localStorage.getItem('agencia_compacta') === '1';
  const item = (act, titulo, desc) => `<button data-act="${act}" class="card p-4 mb-3 w-full text-left block"><div class="text-white font-black italic uppercase text-sm">${titulo}</div><div class="text-gray-500 text-[11px] mt-1">${desc}</div></button>`;
  const grupo = (sub, titulo, desc) => `<button data-act="config-sub" data-sub="${sub}" class="card p-4 mb-3 w-full text-left flex items-center justify-between"><div><div class="text-white font-black italic uppercase text-sm">${titulo}</div><div class="text-gray-500 text-[11px] mt-1">${desc}</div></div><i data-lucide="chevron-right" class="w-5 h-5 text-amber-500"></i></button>`;
  const voltar = `<button data-act="config" class="text-amber-500 text-[11px] font-black uppercase mb-3">← Configurações</button>`;
  const titulo = (t) => `<h2 class="text-amber-500 font-black italic uppercase text-lg mb-3">${t}</h2>`;
  let corpo;
  if (configSub === 'conta') corpo = `${voltar}${titulo('Minha conta')}
    <div class="card p-4 mb-3"><div class="text-[9px] text-gray-500 font-black uppercase mb-1">Agência</div><div class="text-white font-black italic uppercase text-sm truncate">${esc((perfil && perfil.nome) || 'Sem nome')}</div><div class="text-gray-400 text-xs truncate">${esc(email || '')}</div></div>
    <form id="f-nome-exibido" class="card p-4 mb-3 space-y-2"><div class="text-[9px] text-gray-500 font-black uppercase">Nome exibido no app</div><input name="nome" class="campo" maxlength="40" value="${esc((perfil && (perfil.nomeExibido || perfil.nome)) || '')}"><button class="btn-line">Salvar nome</button></form>
    ${item('plano', 'Plano de assinatura', 'Valores, faixas e desconto no Pix')}
    ${item('redefinir-senha', 'Redefinir senha', 'Receba um link no e-mail para trocar a senha')}
    <button data-act="excluir-conta" class="w-full py-4 rounded-xl border border-red-900/50 text-[10px] font-black uppercase text-red-500 mt-4">Excluir minha conta</button>`;
  else if (configSub === 'equipe') corpo = `${voltar}${titulo('Equipe')}
    ${item('equipe-hoje', 'Equipe hoje', 'Andamento de cada promotor no dia')}
    ${item('convites', 'Convites enviados', 'Promotores convidados e situação de cada convite')}
    ${item('marcas-agencia', 'Marcas da agência', 'Cadastrar as marcas que a agência representa')}`;
  else if (configSub === 'relatorios') corpo = `${voltar}${titulo('Relatórios')}
    <p class="text-gray-500 text-[11px] mb-4">Os relatórios ficam aqui para baixar. Nada é enviado por e-mail.</p>
    <div class="card p-4 mb-3">
      <div class="text-[9px] text-gray-500 font-black uppercase mb-2">Liberar relatório semanal</div>
      <form id="f-agenda" class="space-y-2">
        <select name="dia" class="campo">${DIAS_AGENDA.map((n, i) => `<option value="${i}" ${Number(relatorioAgenda().dia) === i ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <input name="hora" type="time" value="${esc(relatorioAgenda().hora)}" class="campo">
        <button class="btn">Salvar dia e horário</button>
      </form>
      <p class="text-[11px] text-gray-400 mt-3">${ultimaLiberacao() ? 'Disponível desde ' + fmtQuando(ultimaLiberacao()) + '.' : 'Ainda não liberado.'}<br>Próxima liberação: <b class="text-gray-200">${fmtQuando(proximaLiberacao())}</b></p>
    </div>
    <button data-act="rel-semanal" class="card p-4 mb-3 w-full text-left block"><div class="text-white font-black italic uppercase text-sm">Relatório semanal</div><div class="text-gray-500 text-[11px] mt-1">Últimos 7 dias da equipe, com motivos e adiadas · baixar em HTML</div></button>
    <button data-act="rel-mensal" class="card p-4 mb-3 w-full text-left block"><div class="text-white font-black italic uppercase text-sm">Relatório mensal</div><div class="text-gray-500 text-[11px] mt-1">Últimos 30 dias da equipe, com motivos e adiadas · baixar em PDF</div></button>
    <button data-act="rel-planilha" class="card p-4 mb-3 w-full text-left block"><div class="text-white font-black italic uppercase text-sm">Planilha da equipe</div><div class="text-gray-500 text-[11px] mt-1">Visitas e vencidos retirados de todos os promotores · baixar em CSV</div></button>
    <button data-act="rel-informativos" class="card p-4 mb-3 w-full text-left block"><div class="text-white font-black italic uppercase text-sm">Informativos</div><div class="text-gray-500 text-[11px] mt-1">Histórico de informativos enviados aos promotores · baixar em TXT</div></button>`;
  else if (configSub === 'pagamentos') corpo = `${voltar}${titulo('Pagamentos')}
    <p class="text-gray-500 text-[11px] mb-4">Todas as cobranças da agência, da mais recente para a mais antiga.</p>
    ${listaPagamentos === null ? (pagamentosErro ? `<div class="text-center py-6"><div class="text-gray-400 text-xs">Não foi possível carregar os pagamentos.</div><button data-act="pagamentos-tentar" class="btn-line mt-3">Tentar novamente</button></div>` : '<div class="text-gray-500 text-xs py-6 text-center">Carregando pagamentos…</div>') : (listaPagamentos.length ? listaPagamentos.map(linhaPagamento).join('') : '<div class="text-gray-500 text-xs py-6 text-center">Nenhuma cobrança registrada.</div>')}`;
  else if (configSub === 'validades') {
    const filtradas = listaValidades === null ? null : listaValidades.filter(v => janelaValidades === 10 ? true : v.dias <= janelaValidades);
    const resumo = listaValidades === null ? '' : (() => { const n = listaValidades.length, h = listaValidades.filter(v => v.dias === 0).length, a = listaValidades.filter(v => v.dias === 1).length; const partes = [`${n} produto${n === 1 ? '' : 's'} a vencer`]; if (h) partes.push(`${h} vence${h === 1 ? '' : 'm'} hoje`); if (a) partes.push(`${a} vence${a === 1 ? '' : 'm'} amanhã`); return `<p class="text-gray-400 text-xs mb-3">${partes.join(' · ')}</p>`; })();
    const chip = (j, rotulo) => `<button data-act="validades-janela" data-janela="${j}" class="px-4 py-2 rounded-full text-[11px] font-black uppercase ${janelaValidades === j ? 'bg-amber-500 text-black' : 'text-gray-400 border border-gray-700'}">${rotulo}</button>`;
    corpo = `${voltar}${titulo('Validades')}
    <p class="text-gray-500 text-[11px] mb-2">Produtos a vencer da equipe, do mais urgente para o menos urgente.</p>
    <p class="text-gray-500 text-[11px] mb-4">1–2 dias vermelho · 3–5 dias laranja · 6–10 dias branco.</p>
    ${listaValidades === null ? (validadesErro ? `<div class="text-center py-6"><div class="text-gray-400 text-xs">Não foi possível carregar as validades.</div><button data-act="validades-tentar" class="btn-line mt-3">Tentar novamente</button></div>` : '<div class="text-gray-500 text-xs py-6 text-center">Carregando validades…</div>') : `${resumo}<div class="flex gap-2 mb-4">${chip(0, 'Hoje')}${chip(7, '7 dias')}${chip(10, '10 dias')}</div>${filtradas.length ? filtradas.map(linhaValidade).join('') : '<div class="text-gray-500 text-xs py-6 text-center">Nenhum produto vencendo neste período.</div>'}`}`;
  }
  else if (configSub === 'pref') corpo = `${voltar}${titulo('Preferências e ajuda')}
    ${item('tema-alternar', 'Tema', localStorage.getItem('agencia_tema') === 'claro' ? 'Claro (toque para escuro)' : 'Escuro (toque para claro)')}
    ${item('texto-alternar', 'Tamanho do texto', grande ? 'Grande (toque para normal)' : 'Normal (toque para grande)')}
    ${item('contraste-alternar', 'Alto contraste', contraste ? 'Ligado (toque para desligar)' : 'Desligado (toque para ligar)')}
    ${item('compacta-alternar', 'Lista compacta', compacta ? 'Ligada (toque para desligar)' : 'Desligada (toque para ligar)')}
    ${item('ativar-notif', 'Notificações no celular', 'Receber aviso quando um promotor pedir aprovação ou concluir a rota')}
    ${item('instalar', 'Aplicativo', 'Como instalar na tela inicial do celular')}
    <a href="mailto:sac.ajudante@gmail.com?subject=Agência%20-%20Promotor%20Ajudante" class="card p-4 mb-3 block"><div class="text-white font-black italic uppercase text-sm">Central de atendimento</div><div class="text-gray-500 text-[11px] mt-1">Fale com a Melo Staff por e-mail</div></a>
    ${item('termos', 'Termos de uso', 'Regras de uso do aplicativo')}
    ${item('privacidade', 'Política de privacidade', 'Como os dados são tratados')}`;
  else corpo = `${grupo('conta', 'Minha conta', 'Nome, plano, senha e exclusão')}
    ${grupo('equipe', 'Equipe', 'Equipe hoje, convites e marcas')}
    ${grupo('relatorios', 'Relatórios', 'Relatório semanal e backup')}
    ${grupo('pagamentos', 'Pagamentos', 'Histórico de cobranças: Pix, cartão e status')}
    ${grupo('validades', 'Validades', 'Produtos a vencer da equipe: promotor, loja, marca e dias restantes')}
    ${grupo('pref', 'Preferências e ajuda', 'Texto, contraste, lista, aplicativo e suporte')}
    <a href="https://www.instagram.com/promotorajudante" target="_blank" rel="noopener" class="card p-4 mb-3 w-full text-left flex items-center justify-between"><div><div class="text-white font-black italic uppercase text-sm">Instagram do app</div><div class="text-gray-500 text-[11px] mt-1">@promotorajudante</div></div><i data-lucide="instagram" class="w-5 h-5 text-amber-500"></i></a>
    <button data-act="sair" class="w-full py-4 rounded-xl border border-red-900/50 text-[10px] font-black uppercase text-red-500 mt-6">Sair da conta</button>
    <p class="text-center text-[10px] text-gray-600 mt-6">Agência · ${VERSAO_AGENCIA}</p>`;
  tela(corpo);
  ligarForm('f-agenda', salvarAgenda);
  ligarForm('f-nome-exibido', salvarNomeExibido);
  if (configSub === 'pagamentos' && listaPagamentos === null && !pagamentosErro) carregarPagamentos();
  if (configSub === 'validades' && listaValidades === null && !validadesErro) carregarValidades();
}

// ---------- Histórico de pagamentos ----------
// Lê a coleção top-level `cobrancas` (agenciaUid == usuário): cada doc tem
// plano, qtd, valor, status (aguardando/pago/ativo) e criadoEm; o Pix direto
// grava metodo 'pix', o mensal no cartão não grava metodo. As renovações
// mensais vivem na subcoleção cobrancas/{id}/pagamentos ({valor, pagoEm}) e
// entram como linhas "Renovação mensal".
let listaPagamentos = null, pagamentosErro = false;
let listaValidades = null, validadesErro = false, janelaValidades = 10;
function metodoPagamento(c) {
  if (c.metodo === 'pix') return 'Pix';
  if (c.plano === 'mensal') return 'Cartão';
  return 'Pix';
}
function statusPagamento(c) {
  if (c.status === 'pago') return ['PAGO', 'text-green-400 border-green-600'];
  if (c.status === 'ativo') return ['ATIVO', 'text-green-400 border-green-600'];
  return ['AGUARDANDO', 'text-amber-500 border-amber-500'];
}
function linhaPagamento(c) {
  const [rotulo, cls] = statusPagamento(c);
  const data = dataDe(c.pagoEm || c.ativadoEm || c.criadoEm);
  const qtd = c.qtd || 1;
  const planoTxt = (c.renovacao ? 'Renovação mensal' : 'Plano ' + (c.plano === 'anual' ? 'anual' : 'mensal')) + ' · ' + qtd + (qtd === 1 ? ' promotor' : ' promotores');
  return `<div class="card p-4 mb-3">
    <div class="flex items-center justify-between"><div class="text-white font-black italic uppercase text-sm">${data ? dataBR(isoLocal(data)) : 'Sem data'}</div><span class="px-2 py-1 rounded-lg border text-[10px] font-black ${cls}">${rotulo}</span></div>
    <div class="text-gray-500 text-[11px] mt-1">${esc(planoTxt)}</div>
    <div class="text-gray-200 font-black text-sm mt-1">${esc(metodoPagamento(c))} · ${brl(Number(c.valor) || 0)}</div>
  </div>`;
}
async function carregarPagamentos() {
  if (!user) return;
  try {
    const snap = await getDocs(query(collection(db, 'cobrancas'), where('agenciaUid', '==', user.uid)));
    const lista = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    await Promise.all(lista.filter(c => c.plano === 'mensal').map(async c => {
      const s = await getDocs(collection(db, 'cobrancas', c.id, 'pagamentos'));
      s.docs.forEach(p => { const v = p.data(); lista.push({ id: c.id + '/' + p.id, renovacao: true, plano: 'mensal', qtd: c.qtd, valor: v.valor, status: 'pago', pagoEm: v.pagoEm, criadoEm: v.pagoEm }); });
    }));
    lista.sort((a, b) => (dataDe(b.pagoEm || b.ativadoEm || b.criadoEm) || new Date(0)).getTime() - (dataDe(a.pagoEm || a.ativadoEm || a.criadoEm) || new Date(0)).getTime());
    listaPagamentos = lista; pagamentosErro = false;
  } catch (e) { pagamentosErro = true; }
  if (telaAtual === 'config' && configSub === 'pagamentos') telaConfig('pagamentos');
}

// ---------- Painel de validades da equipe ----------
const diasRestantes = (iso) => { const a = new Date(isoLocal(new Date()) + 'T00:00:00'), b = new Date(iso + 'T00:00:00'); return Math.round((b - a) / 86400000); };
const linhaValidade = (v) => {
  const cor = v.dias <= 2 ? 'text-red-400 border-red-500' : v.dias <= 5 ? 'text-amber-500 border-amber-500' : 'text-white border-gray-400';
  const selo = v.dias === 0 ? 'HOJE' : v.dias === 1 ? '1 DIA' : v.dias + ' DIAS';
  return `<div class="card p-4 mb-3"><div class="flex items-start justify-between gap-3"><div class="min-w-0"><div class="text-white font-black text-sm truncate">${esc(v.nome)}</div><div class="text-gray-500 text-[11px] mt-1">${esc(v.marca.toUpperCase())} · ${esc(v.loja)}</div><div class="text-gray-400 text-[11px] mt-1">${esc(v.promotor)} · vence ${dataBR(v.data)}</div></div><span class="shrink-0 px-2 py-1 rounded-lg border text-[10px] font-black whitespace-nowrap ${cor}">${selo}</span></div></div>`;
};
async function carregarValidades() {
  try {
    const itens = [];
    for (const p of promotores) {
      try {
        const d = await dadosComRetry(p.uid);
        const nomeLoja = (id) => (d.lojas.find(l => l.id === id) || {}).nome || '';
        const nomeMarca = (lojaId, marcaId) => { const l = d.lojas.find(x => x.id === lojaId); if (!l) return null; const m = (l.marcas || []).find(x => x.id === marcaId); if (m) return m.nome; if ((l.marcas || []).length === 1) return l.marcas[0].nome; return null; };
        d.produtos.forEach(x => {
          const iso = typeof x.data === 'string' ? x.data.slice(0, 10) : (x.data && x.data.toDate ? isoLocal(dataDe(x.data)) : null);
          if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
          const dias = diasRestantes(iso);
          if (dias < 0 || dias > 10) return;
          itens.push({ nome: x.nome || 'Produto', marca: String(x.marcaNome || x.marca || nomeMarca(x.lojaId, x.marcaId) || 'Sem marca'), loja: nomeLoja(x.lojaId) || x.lojaNome || 'Loja', promotor: p.apelido || p.nome || 'Promotor', data: iso, dias });
        });
      } catch (e) { console.error(e); }
    }
    itens.sort((a, b) => a.dias - b.dias || a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome, 'pt-BR'));
    listaValidades = itens; validadesErro = false;
  } catch (e) { console.error(e); validadesErro = true; }
  if (telaAtual === 'config' && configSub === 'validades') telaConfig('validades');
}

// ---------- Plano de assinatura (cobrança real: anual Pix ou mensal no cartão) ----------
const PLANO_AGENCIA = { mensal: 59.90, anual: 629 };
const PLANO_PROMOTOR = { mensal: 49.90, anual: 500 };
const FAIXAS_PLANO = [
  { ate: 5, nome: '1 a 5 promotores', desc: 0.10 },
  { ate: 10, nome: '6 a 10 promotores', desc: 0.15 },
  { ate: Infinity, nome: 'Acima de 11 promotores', desc: 0.20 },
];
const COBRANCA_ATIVA = true;
const PAGAMENTO_URL = 'https://promotor-ajudante.vercel.app/api/criar-cobranca';
const PAGAMENTO_PIX_URL = 'https://promotor-ajudante.vercel.app/api/criar-pix';
const VERIFICAR_PIX_URL = 'https://promotor-ajudante.vercel.app/api/verificar-pagamento';
let pixTimer = null;                  // verificação automática do pagamento Pix
let pixValidaAteAntes = 0;           // validaAte (ms) antes de gerar o Pix
let pixCobrancaId = null;            // cobrança do Pix exibido na tela
let pixVerificando = false;          // evita duas verificações ao mesmo tempo
let planoTipo = 'anual';                       // 'anual' (Pix) ou 'mensal' (cartão)
let planoLista = [{ nome: '', email: '' }];    // promotores informados pela agência
const brl = (v) => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim());
function faixaPlano(n) { return FAIXAS_PLANO.find((f) => n <= f.ate) || FAIXAS_PLANO[0]; }
function calcPlano(n) {
  const q = Math.max(1, n);
  const mensal = PLANO_AGENCIA.mensal + PLANO_PROMOTOR.mensal * q;
  const anual = PLANO_AGENCIA.anual + PLANO_PROMOTOR.anual * q;
  const faixa = faixaPlano(q);
  return { mensal, anual, faixa, pix: anual * (1 - faixa.desc) };
}
function promotoresValidos() {
  const vistos = new Set();
  return planoLista.filter((p) => {
    const e = p.email.trim().toLowerCase();
    if (!emailOk(e) || vistos.has(e) || e === (email || '').toLowerCase()) return false;
    vistos.add(e);
    return true;
  });
}
const TESTE_DIAS = 60;
function temAcessoAgencia(perfil, assin) {
  const agora = Date.now();
  const paga = !!(assin && assin.validaAte && assin.validaAte.toMillis() > agora);
  const ini = perfil.inicioTeste && perfil.inicioTeste.toMillis ? perfil.inicioTeste.toMillis() : null;
  const emTeste = ini !== null && agora < ini + TESTE_DIAS * 86400000;
  return paga || emTeste;
}
function telaBloqueio() { telaPlanos({ bloqueio: true }); }
function telaPlanos(opts = {}) {
  pararPixTimer();
  if (!opts.bloqueio) salvarAnterior('planos');
  const bloqueio = !!opts.bloqueio;
  $('#topo').classList.remove('hidden');
  $('#titulo').textContent = 'Plano de assinatura';
  const validos = promotoresValidos();
  const n = Math.max(1, validos.length);
  const r = calcPlano(n);
  const valorAtual = planoTipo === 'mensal' ? r.mensal : r.pix;
  const linhas = planoLista.map((p, i) => `
    <div class="card p-3 mb-2">
      <div class="flex items-center justify-between mb-2"><span class="text-[10px] text-gray-500 font-black uppercase">Promotor ${i + 1}</span>
        ${planoLista.length > 1 ? `<button data-plano-rem="${i}" class="text-red-500 text-[11px] font-black uppercase">Remover</button>` : ''}</div>
      <input data-plano-campo="nome" data-i="${i}" class="campo mb-2" placeholder="Nome do promotor" value="${p.nome.replace(/"/g, '&quot;')}">
      <input data-plano-campo="email" data-i="${i}" class="campo" type="email" placeholder="E-mail do promotor" value="${p.email.replace(/"/g, '&quot;')}">
    </div>`).join('');
  const faixasLista = FAIXAS_PLANO.map((f) => {
    const c = calcPlano(f.ref || (f.ate === 5 ? 1 : f.ate === 10 ? 6 : 11));
    return `<div class="py-2 border-b border-gray-800 text-[12px]"><div class="flex justify-between"><span class="text-gray-200">${f.nome}</span><b class="text-amber-500">${Math.round(f.desc * 100)}%</b></div><div class="text-[11px] text-gray-400 mt-1">Mensal ${brl(c.mensal)} · Anual Pix ${brl(c.pix)}</div></div>`;
  }).join('');
  tela(`
    ${bloqueio
      ? `<div class="text-center mb-4 mt-2"><div class="text-lg font-black text-white">Realize seu pagamento para continuar</div><div class="text-[12px] text-gray-400 mt-2">Seu período de teste de 60 dias terminou. Escolha um plano para voltar a usar o app.</div></div>`
      : `<button data-act="config-sub" data-sub="conta" class="text-amber-500 text-[11px] font-black uppercase mb-3">← Minha conta</button>`}
    <h2 class="text-amber-500 font-black italic uppercase text-lg mb-2">Plano de assinatura</h2>
    <p class="text-gray-400 text-[12px] mb-4">Informe os promotores da equipe. Quem já tem conta recebe o convite. Quem não tem recebe a conta criada.</p>

    <div class="card p-3 mb-3 grid grid-cols-2 gap-2">
      <button data-plano-tipo="anual" class="${planoTipo === 'anual' ? 'btn' : 'btn-line'} text-[12px]">Anual · Pix</button>
      <button data-plano-tipo="mensal" class="${planoTipo === 'mensal' ? 'btn' : 'btn-line'} text-[12px]">Mensal · cartão</button>
    </div>

    <div class="mb-3">${linhas}</div>
    <button data-plano-add class="btn-line w-full mb-4">+ Adicionar promotor</button>

    <div class="card p-4 mb-3 space-y-2">
      <div class="flex justify-between text-sm"><span class="text-gray-400">Promotores com e-mail válido</span><b id="plano-validos" class="text-white">${validos.length}</b></div>
      <div class="flex justify-between text-sm"><span class="text-gray-400">Faixa</span><b id="plano-faixa" class="text-amber-500">${r.faixa.nome}</b></div>
      <div class="flex justify-between text-sm"><span class="text-gray-400">${planoTipo === 'mensal' ? 'Valor mensal (cartão)' : 'Valor anual (Pix, ' + Math.round(r.faixa.desc * 100) + '% off)'}</span><b id="plano-valor" class="text-amber-500">${brl(valorAtual)}</b></div>
      ${planoTipo === 'mensal' ? '' : `<div class="flex justify-between text-[11px]"><span class="text-gray-500">Anual sem desconto</span><span id="plano-cheio" class="text-gray-400">${brl(r.anual)}</span></div>`}
    </div>

    <button data-act="plano-pagar" class="btn w-full mb-2">${planoTipo === 'mensal' ? 'Assinar no cartão (mensal)' : 'Pagar anual com Pix'}</button>
    <p id="plano-msg" class="text-[12px] text-gray-400 mb-4"></p>

    <div class="card p-4 mb-3">
      <div class="text-[9px] text-gray-500 font-black uppercase mb-1">Faixas de promotores</div>
      ${faixasLista}
    </div>
    <p class="text-[11px] text-gray-500 mb-2">Mensal: soma das mensalidades (agência + promotores), no cartão de crédito com renovação automática.</p>
    <p class="text-[11px] text-gray-500 mb-4">Anual: soma dos anuais. No Pix, tem o desconto da faixa.</p>
    <a href="https://promotor-ajudante.vercel.app/apresentacao.html?app=agencia" class="block text-center text-[12px] font-bold text-amber-500 mb-4">Quer saber mais sobre o app? <span class="underline">Saiba mais sobre o app</span></a>
    ${bloqueio
      ? `<button data-act="sair" class="w-full py-4 rounded-xl border border-red-900/50 text-[10px] font-black uppercase text-red-500 mt-2">Sair da conta</button>`
      : `<button data-act="config-sub" data-sub="conta" class="btn-line w-full">Voltar</button>`}`);

  // ligações feitas depois de desenhar a tela (sem perder o foco ao digitar)
  document.querySelectorAll('[data-plano-campo]').forEach((el) => el.addEventListener('input', (ev) => {
    planoLista[Number(el.dataset.i)][el.dataset.planoCampo] = ev.target.value;
    atualizarResumoPlano();
  }));
  document.querySelectorAll('[data-plano-tipo]').forEach((el) => el.addEventListener('click', () => { planoTipo = el.dataset.planoTipo; telaPlanos(); }));
  document.querySelectorAll('[data-plano-rem]').forEach((el) => el.addEventListener('click', () => { planoLista.splice(Number(el.dataset.planoRem), 1); telaPlanos(); }));
  const add = document.querySelector('[data-plano-add]');
  if (add) add.addEventListener('click', () => { planoLista.push({ nome: '', email: '' }); telaPlanos(); });
}
// atualiza contador, faixa e valores da tela de planos enquanto digita
function atualizarResumoPlano() {
  const v = promotoresValidos();
  const n2 = Math.max(1, v.length);
  const r2 = calcPlano(n2);
  const el = (id) => document.getElementById(id);
  if (el('plano-validos')) el('plano-validos').textContent = v.length;
  if (el('plano-faixa')) el('plano-faixa').textContent = r2.faixa.nome;
  if (el('plano-valor')) el('plano-valor').textContent = brl(planoTipo === 'mensal' ? r2.mensal : r2.pix);
  if (el('plano-cheio')) el('plano-cheio').textContent = brl(r2.anual);
}
async function pagarPlano() {
  const msg = document.getElementById('plano-msg');
  const set = (t) => { if (msg) msg.textContent = t; };
  const u = auth.currentUser;
  if (!u) return set('Entre na sua conta para pagar.');
  const validos = promotoresValidos();
  if (!validos.length) return set('Informe pelo menos um promotor com e-mail válido.');
  if (validos.some((p) => !p.nome.trim())) return set('Preencha o nome de todos os promotores.');
  set('Abrindo o pagamento...');
  try {
    const token = await u.getIdToken();
    // anual: Pix direto no app, com QR Code (sem sair para o checkout)
    if (planoTipo === 'anual') {
      const r = await fetch(PAGAMENTO_PIX_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({
          plano: planoTipo,
          promotores: validos.map((p) => ({ nome: p.nome.trim(), email: p.email.trim().toLowerCase() })),
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.qrCode || !j.copiaCola) throw new Error(j.erro || ('http-' + r.status));
      return telaPix(j);
    }
    // mensal: assinatura no cartão, via checkout do Mercado Pago
    const r = await fetch(PAGAMENTO_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({
        plano: planoTipo,
        promotores: validos.map((p) => ({ nome: p.nome.trim(), email: p.email.trim().toLowerCase() })),
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.url) throw new Error(j.erro || ('http-' + r.status));
    window.location.href = j.url;
  } catch (e) {
    set('Não foi possível abrir o pagamento (' + e.message + '). Tente de novo.');
  }
}
function pararPixTimer() { if (pixTimer) { clearInterval(pixTimer); pixTimer = null; } pixCobrancaId = null; }
// tela do Pix: QR Code, copia e cola e verificação automática do pagamento
async function telaPix(d) {
  pararPixTimer();
  pixCobrancaId = d.cobrancaId || null;
  salvarAnterior('planos');
  // guarda o validaAte atual para saber quando o pagamento liberar o acesso
  try {
    const u = auth.currentUser;
    const s = u ? await getDoc(doc(db, 'assinaturas', u.uid)).catch(() => null) : null;
    const a = s && s.exists() ? s.data() : null;
    pixValidaAteAntes = a && a.validaAte && a.validaAte.toMillis ? a.validaAte.toMillis() : 0;
  } catch (e) { pixValidaAteAntes = 0; }
  $('#topo').classList.remove('hidden');
  $('#titulo').textContent = 'Pagar com Pix';
  const exp = d.expiracao ? new Date(d.expiracao).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  tela(`
    <button data-act="config-sub" data-sub="conta" class="text-amber-500 text-[11px] font-black uppercase mb-3">← Minha conta</button>
    <h2 class="text-amber-500 font-black italic uppercase text-lg mb-2">Pague com Pix</h2>
    <p class="text-gray-400 text-[12px] mb-4">Escaneie o QR Code com o app do seu banco ou copie o código Pix abaixo.</p>
    <div class="card p-4 mb-3 text-center">
      <img src="data:image/png;base64,${d.qrCode}" alt="QR Code Pix" class="mx-auto w-56 h-56 bg-white rounded-xl p-2">
      <div class="flex justify-between text-sm mt-4"><span class="text-gray-400">Valor</span><b class="text-amber-500">${brl(d.valor)}</b></div>
      ${exp ? `<div class="flex justify-between text-[11px] mt-1"><span class="text-gray-500">${d.validadeMinutos ? 'QR Code válido por ' + d.validadeMinutos + ' minutos · até' : 'QR Code válido até'}</span><span class="text-gray-400">${exp}</span></div>` : ''}
    </div>
    <div class="card p-4 mb-3">
      <div class="text-[9px] text-gray-500 font-black uppercase mb-2">Pix copia e cola</div>
      <p id="pix-codigo" class="text-[11px] text-gray-300 break-all mb-3">${esc(d.copiaCola)}</p>
      <button id="pix-copiar" class="btn-line w-full">Copiar código Pix</button>
    </div>
    <button id="pix-verificar" class="btn w-full mb-2">Já paguei — verificar</button>
    <p id="pix-msg" class="text-[12px] text-gray-400 mb-4">Assim que o pagamento for confirmado, seu acesso é liberado automaticamente.</p>
    <button id="pix-voltar" class="btn-line w-full">Voltar ao plano</button>`);
  const copiar = document.getElementById('pix-copiar');
  if (copiar) copiar.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(d.copiaCola); copiar.textContent = 'Código copiado!'; }
    catch (e) {
      const t = document.getElementById('pix-codigo');
      if (t) { const r = document.createRange(); r.selectNodeContents(t); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
      copiar.textContent = 'Código selecionado — copie com Ctrl+C';
    }
    setTimeout(() => { copiar.textContent = 'Copiar código Pix'; }, 3000);
  });
  const verificar = document.getElementById('pix-verificar');
  if (verificar) verificar.addEventListener('click', () => verificarPix(false));
  const voltar = document.getElementById('pix-voltar');
  if (voltar) voltar.addEventListener('click', () => { pararPixTimer(); telaPlanos(); });
  // verifica sozinho a cada 15s por até 5 minutos
  let tentativas = 0;
  pixTimer = setInterval(() => { tentativas++; if (tentativas > 20) return pararPixTimer(); verificarPix(true); }, 15000);
}
async function verificarPix(silencioso) {
  const msg = document.getElementById('pix-msg');
  if (!msg) return pararPixTimer();   // saiu da tela do Pix: para de verificar
  const set = (t) => { if (msg) msg.textContent = t; };
  if (pixVerificando) return;
  pixVerificando = true;
  try {
    const u = auth.currentUser;
    if (!u) return set('Entre na sua conta para verificar.');
    // 1) confirma direto no Mercado Pago (não depende do webhook do painel)
    if (pixCobrancaId) {
      try {
        const token = await u.getIdToken();
        const r = await fetch(VERIFICAR_PIX_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body: JSON.stringify({ cobrancaId: pixCobrancaId }),
        });
        const v = await r.json().catch(() => ({}));
        if (r.ok && v.pago) {
          pararPixTimer();
          set('Pagamento confirmado! Acesso liberado.');
          setTimeout(() => telaPrincipal(), 1500);
          return;
        }
      } catch (e) { /* cai para a verificação pela assinatura abaixo */ }
    }
    // 2) via assinatura liberada pelo webhook
    const s = await getDoc(doc(db, 'assinaturas', u.uid)).catch(() => null);
    const a = s && s.exists() ? s.data() : null;
    const ate = a && a.validaAte && a.validaAte.toMillis ? a.validaAte.toMillis() : 0;
    if (ate > Date.now() && ate > pixValidaAteAntes) {
      pararPixTimer();
      set('Pagamento confirmado! Acesso liberado.');
      setTimeout(() => telaPrincipal(), 1500);
      return;
    }
    if (!silencioso) set('Ainda não confirmamos o pagamento. Aguarde alguns instantes e toque em verificar de novo.');
  } catch (e) {
    if (!silencioso) set('Não foi possível verificar agora. Tente de novo.');
  } finally {
    pixVerificando = false;
  }
}
function telaEquipeHoje() {
  salvarAnterior('equipe');
  telaAtual = 'equipe';
  $('#topo').classList.remove('hidden');
  $('#titulo').textContent = 'Equipe hoje';
  tela(`
    <button data-act="config" class="text-amber-500 text-[11px] font-black uppercase mb-3">← Configurações</button>
    <div id="resumo-equipe"><div class="card p-4 text-gray-500 text-xs">Carregando...</div></div>
    <div class="flex gap-2 mt-3"><button data-act="equipe-hoje" class="flex-1 py-2 rounded-xl border border-amber-500/60 text-amber-500 text-[10px] font-black uppercase">Atualizar</button><button data-act="compartilhar-resumo" class="flex-1 py-2 rounded-xl border border-amber-500/60 text-amber-500 text-[10px] font-black uppercase">Compartilhar</button><button data-act="imprimir-equipe" class="flex-1 py-2 rounded-xl bg-amber-500 text-black text-[10px] font-black uppercase">PDF</button></div>`);
  carregarResumo();
}

// ---------- relatório ----------
async function abrirRelatorio(uid) {
  const p = promotores.find(x => x.uid === uid); if (!p) return;
  salvarAnterior('relatorio');
  atual = uid;
  $('#titulo').textContent = p.apelido || p.nome || 'Promotor';
  tela('<p class="text-gray-500 text-sm">Carregando...</p>');
  try {
    const d = await dadosFiltrados(uid);
    const hoje = isoLocal(new Date());
    const ini = isoLocal(new Date(Date.now() - (periodoRel - 1) * 86400000));
    const dentro = (iso) => !!iso && iso >= ini && iso <= hoje;
    const marcasPromotor = (p.marcas && p.marcas.length) ? p.marcas : [...new Set(d.lojas.flatMap(l => (l.marcas || []).map(m => String(m.nome).trim())).filter(Boolean))];

    const lojasOrdenadas = d.lojas.slice().sort((x, y) => (x.nome || '').localeCompare(y.nome || '', 'pt-BR'));
    const cards = lojasOrdenadas.map(l => {
      const vs = d.visitas.filter(v => v.lojaId === l.id && dentro(v.data)).sort((x, y) => (y.data + (y.hora || '')).localeCompare(x.data + (x.hora || '')));
      const feita = vs.find(v => !v.semVisita && !v.adiadaPara && !v.extra);
      const semV = vs.find(v => v.semVisita && !v.adiadaPara);

      // quantidade retirada por marca do promotor, nesta loja, no período
      const retirado = {};
      d.vencidos.filter(x => x.lojaId === l.id && dentro(x.dataRetirada)).forEach(x => {
        const m = norm(x.marcaNome || x.marca);
        retirado[m] = (retirado[m] || 0) + (Number(x.qtd) || 0);
      });
      const quantidades = marcasPromotor.map(m => `<div class="flex justify-between text-xs py-1 border-b border-gray-800 last:border-0"><span class="text-gray-400">${esc(m)}</span><span class="text-gray-200 font-bold">${retirado[norm(m)] || 0} un.</span></div>`).join('');

      let cor, titulo, corpo;
      if (feita) {
        cor = '#22c55e'; titulo = 'Visitada';
        corpo = `<div class="text-gray-300 text-xs">Visitada em ${dataBR(feita.data)} às ${esc(feita.hora || '')}</div>`;
      } else if (semV) {
        cor = '#ef4444'; titulo = 'Não visitada';
        const prox = proximaDataLoja(l, semV.data);
        corpo = `<div class="text-gray-300 text-xs">Sem visita informada em ${dataBR(semV.data)}${semV.hora ? ' às ' + esc(semV.hora) : ''}</div>
          <div class="text-white font-bold text-sm mt-1">${esc(semV.motivo || 'Sem motivo informado')}</div>
          <div class="text-gray-300 text-xs mt-1">Próxima visita: <b class="text-gray-100">${prox ? dataBR(prox) : 'não definida'}</b></div>`;
      } else {
        cor = '#6b7280'; titulo = 'Sem registro';
        corpo = '<div class="text-gray-500 text-xs">Sem registro de visita no período</div>';
      }
      return `<div class="card p-4 mb-3" style="border-left:4px solid ${cor}">
        <div class="flex items-start justify-between gap-2 mb-2">
          <div class="text-white font-black italic uppercase text-sm">${esc(l.nome)}</div>
          <span class="text-[9px] font-black uppercase whitespace-nowrap" style="color:${cor}">${titulo}</span>
        </div>
        ${corpo}
        <div class="text-[10px] mt-2 ${diasSemVisita(d, l) > 3 ? 'text-red-400 font-bold' : 'text-gray-500'}">${diasSemVisita(d, l) === null ? 'Nunca visitada' : diasSemVisita(d, l) === 0 ? 'Visitada hoje' : `${diasSemVisita(d, l)} dia(s) sem visita`}</div>
        <div class="mt-3">${quantidades || '<div class="text-gray-500 text-xs">Nenhuma marca</div>'}</div>
      </div>`;
    }).join('');

    tela(`
      <button data-act="voltar" class="text-amber-500 text-[11px] font-black uppercase mb-3">← Promotores</button>
      <div class="flex justify-between items-center mb-3">
        <span class="text-[10px] text-gray-500">Atualizado às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
        <button data-act="rel-atualizar" class="px-3 py-2 rounded-xl border border-amber-500/60 text-amber-500 text-[10px] font-black uppercase">Atualizar</button>
      </div>
      <div class="card p-4 mb-3">
        <div class="text-[9px] text-gray-500 font-black uppercase">Promotor</div>
        <div class="text-white font-black text-lg">${esc(p.nome || '')}</div>
        <div class="text-[9px] text-gray-500 font-black uppercase mt-3">Marcas que atende</div>
        <div class="text-gray-200 text-sm">${marcasPromotor.map(esc).join(' · ') || 'Nenhuma marca'}</div>
        <div class="flex gap-2 mt-2">${[[7, '7 dias'], [15, '15 dias'], [30, '30 dias']].map(([d2, t]) => `<button data-act="periodo-rel" data-d="${d2}" class="px-3 py-1 rounded-lg text-[10px] font-black uppercase border ${periodoRel === d2 ? 'bg-amber-500 text-black border-amber-500' : 'border-gray-700 text-gray-400'}">${t}</button>`).join('')}</div>
        <div class="text-[10px] text-gray-500 mt-2">Período: ${dataBR(ini)} a ${dataBR(hoje)}</div>
        <div class="text-[10px] text-gray-400 mt-1">Retirado por marca: <b class="text-gray-200">${(() => { const t = {}; d.vencidos.filter(x => dentro(x.dataRetirada)).forEach(x => { const m = String(x.marcaNome || x.marca || 'Sem marca'); t[m] = (t[m] || 0) + (Number(x.qtd) || 0); }); return Object.entries(t).map(([m, q]) => `${esc(m)}: ${q} un.`).join(' · ') || 'nenhuma'; })()}</b></div>
        <div class="text-[10px] text-gray-400 mt-1">Última visita registrada: <b class="text-gray-200">${ultimaVisitaTxt(d)}</b></div>
      </div>
      ${d.semFiltro ? '<div class="card p-3 mb-3 text-amber-500 text-[11px] font-bold">Este promotor ainda não tem marcas escolhidas. Mostrando tudo. Toque na etiqueta para escolher.</div>' : ''}
      ${cards || '<div class="card p-4 text-gray-500 text-xs mb-3">Nenhuma loja vinculada a essas marcas.</div>'}
      <div class="card p-4 mb-3">
        <div class="text-[9px] text-gray-500 font-black uppercase mb-2">Informativo ao promotor</div>
        ${(p.comentarios || []).length ? `<div class="mb-3">${(p.comentarios || []).slice(-5).reverse().map(c => `<div class="py-2 border-b border-gray-800 last:border-0"><div class="text-[10px] text-gray-500">${esc(new Date(c.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))}</div><div class="text-gray-200 text-sm">${esc(c.texto)}</div></div>`).join('')}</div>` : '<p class="text-gray-500 text-xs mb-3">Nenhum informativo enviado ainda.</p>'}
        ${p.respostaPromotor ? `<p class="text-amber-500 text-[10px] font-black uppercase mb-1">Resposta do promotor</p><p class="text-gray-200 text-sm mb-3">${esc(p.respostaPromotor)}</p>` : ''}
        <form id="f-comentario" class="space-y-2">
          <textarea name="texto" rows="3" maxlength="500" class="campo" placeholder="Escreva um informativo para o promotor"></textarea>
          <button class="btn-line">Enviar informativo</button>
        </form>
      </div>
      <button data-act="rota" data-uid="${esc(uid)}" class="btn">Ver rota</button>`);
    ligarForm('f-comentario', (e) => salvarComentario(e, uid));
  } catch (e) { console.error(e); tela('<p class="text-red-400 text-sm">Não consegui carregar o relatório.</p>'); }
}

// Última visita feita (não conta sem visita nem adiadas)
function ultimaVisitaFeita(d, lojaId) {
  const feitas = d.visitas.filter(v => (lojaId ? v.lojaId === lojaId : true) && !v.semVisita && !v.extra && !v.adiadaPara).sort((x, y) => (y.data + (y.hora || '')).localeCompare(x.data + (x.hora || '')));
  return feitas[0] || null;
}
function ultimaVisitaTxt(d) {
  const v = ultimaVisitaFeita(d);
  return v ? `${dataBR(v.data)}${v.hora ? ' às ' + esc(v.hora) : ''}` : 'nenhuma';
}
function diasSemVisita(d, l) {
  const v = ultimaVisitaFeita(d, l.id);
  if (!v) return null;
  const [y, m, dd] = v.data.split('-').map(Number);
  const diff = Math.round((Date.now() - new Date(y, m - 1, dd).getTime()) / 86400000);
  return Math.max(0, diff);
}

// Próxima data de atendimento da loja, depois de uma data
function proximaDataLoja(l, depoisISO) {
  const dias = diasDaLoja(l);
  if (!dias.length || !depoisISO) return null;
  const [y, m, dd] = depoisISO.split('-').map(Number);
  for (let k = 1; k <= 21; k++) {
    const dt = new Date(y, m - 1, dd + k);
    if (dias.includes(dt.getDay())) return isoLocal(dt);
  }
  return null;
}

async function salvarComentario(e, uid) {
  e.preventDefault();
  const texto = String(new FormData(e.target).get('texto') || '').trim().slice(0, 500);
  if (!texto) return alert('Escreva o informativo antes de enviar.');
  const p = promotores.find(x => x.uid === uid); if (!p) return;
  const historico = [...(p.comentarios || []), { texto, em: new Date().toISOString() }].slice(-50);
  try {
    await updateDoc(doc(db, 'vinculos', email, 'promotores', uid), { comentario: texto, comentarioEm: new Date(), comentarios: historico });
    p.comentario = texto; p.comentarios = historico;
    abrirRelatorio(uid);
  } catch (err) { console.error(err); alert('Não consegui enviar o informativo. Tente de novo.'); }
}

// ---------- rota em calendário ----------
async function abrirRota(uid) { atual = uid; mes = new Date(); await rotaRender(null); }

async function rotaRender(diaSel) {
  const p = promotores.find(x => x.uid === atual); if (!p) return;
  tela('<p class="text-gray-500 text-sm">Carregando...</p>');
  try {
    const d = await dadosFiltrados(atual);
    const ativos = new Set([...d.visitas.map(v => v.data), ...d.produtos.map(x => x.dia), ...d.vencidos.map(x => x.dataRetirada)].filter(Boolean));
    const ano = mes.getFullYear(), m = mes.getMonth();
    const primeiro = new Date(ano, m, 1).getDay(), total = new Date(ano, m + 1, 0).getDate();
    const nomeMes = mes.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    let celulas = ''; for (let i = 0; i < primeiro; i++) celulas += '<div></div>';
    for (let k = 1; k <= total; k++) {
      const iso = `${ano}-${String(m + 1).padStart(2, '0')}-${String(k).padStart(2, '0')}`;
      const cl = iso === diaSel ? 'bg-amber-500 text-black' : ativos.has(iso) ? 'border border-amber-500 text-amber-500' : 'text-gray-600';
      celulas += `<button data-act="dia" data-dia="${iso}" class="h-10 rounded-lg text-[11px] font-black ${cl}">${k}</button>`;
    }
    let detalhe = '';
    if (diaSel) {
      const visitas = d.visitas.filter(v => v.data === diaSel).sort((a, b) => String(a.hora).localeCompare(String(b.hora)));
      const entradas = d.produtos.filter(x => x.dia === diaSel).length;
      const saidas = d.vencidos.filter(x => x.dataRetirada === diaSel).reduce((t, x) => t + (Number(x.qtd) || 0), 0);
      detalhe = `
        <div class="card p-4 mt-4">
          <div class="text-[9px] text-gray-500 font-black uppercase mb-3">${dataBR(diaSel)}</div>
          ${visitas.length ? visitas.map(v => `
            <div class="flex items-center justify-between py-2 border-b border-gray-800 last:border-0">
              <span class="text-white text-sm font-bold">${esc(v.lojaNome || 'Loja')}</span>
              <span class="text-amber-500 text-sm font-black">${esc(v.hora || '')}</span>
            </div>`).join('') : '<div class="text-gray-500 text-xs">Nenhuma visita neste dia.</div>'}
          <div class="grid grid-cols-2 gap-3 mt-4">
            <div class="card p-3 text-center"><div class="text-[9px] text-gray-500 font-black uppercase">Entradas</div><div class="text-2xl font-black text-amber-500">${entradas}</div><div class="text-[10px] text-gray-500">itens cadastrados</div></div>
            <div class="card p-3 text-center"><div class="text-[9px] text-gray-500 font-black uppercase">Saídas</div><div class="text-2xl font-black text-amber-500">${saidas}</div><div class="text-[10px] text-gray-500">unidades retiradas</div></div>
          </div>
        </div>`;
    }
    tela(`
      <button data-act="voltar" class="text-amber-500 text-[11px] font-black uppercase mb-3">← Promotores</button>
      <div class="card p-4">
        <div class="flex items-center justify-between mb-3">
          <button data-act="mes" data-n="-1" class="text-amber-500 font-black px-3 text-lg">‹</button>
          <div class="text-white font-black italic uppercase text-sm">${esc(nomeMes)}</div>
          <button data-act="mes" data-n="1" class="text-amber-500 font-black px-3 text-lg">›</button>
        </div>
        <div class="grid grid-cols-7 gap-1 text-center text-[9px] text-gray-600 font-black mb-1">${['D','S','T','Q','Q','S','S'].map(x => `<div>${x}</div>`).join('')}</div>
        <div class="grid grid-cols-7 gap-1">${celulas}</div>
      </div>${detalhe}`);
  } catch (e) { console.error(e); tela('<p class="text-red-400 text-sm">Não consegui carregar a rota.</p>'); }
}

// ---------- planilha (CSV) ----------
async function baixarPlanilha(uid) {
  const p = promotores.find(x => x.uid === uid); if (!p) return;
  try {
    const d = await dadosFiltrados(uid);
    const nomeLoja = (id) => (d.lojas.find(l => l.id === id) || {}).nome || '';
    const linhas = [['VISITAS'], ['Data', 'Hora', 'Loja']];
    d.visitas.slice().sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))
      .forEach(v => linhas.push([dataBR(v.data), v.hora, v.lojaNome || nomeLoja(v.lojaId)]));
    linhas.push([], ['ENTRADAS (produtos cadastrados)'], ['Data', 'Produto', 'Loja']);
    d.produtos.forEach(x => linhas.push([dataBR(x.dia), x.nome, nomeLoja(x.lojaId)]));
    linhas.push([], ['SAÍDAS (vencidos retirados)'], ['Data retirada', 'Produto', 'Loja', 'Quantidade', 'Validade', 'Motivo']);
    d.vencidos.forEach(x => linhas.push([dataBR(x.dataRetirada), x.nome, nomeLoja(x.lojaId), x.qtd, dataBR(x.dataVenc), x.motivo || '']));
    const csv = '\uFEFF' + linhas.map(r => r.map(c => `"${celulaSegura(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `Relatorio - ${p.apelido || p.nome} - ${isoLocal(new Date())}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (e) { console.error(e); alert('Não consegui gerar a planilha.'); }
}

// ---------- ações ----------
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, uid = b.dataset.uid;
  if (act === 'google') {
    // redirecionamento: não depende de pop-up, que costuma ser bloqueado no celular
    try { await signInWithRedirect(auth, new GoogleAuthProvider()); }
    catch (err) { console.error(err); telaEntrar('Não consegui entrar com o Google. Código: ' + (err.code || 'desconhecido')); }
  }
  else if (act === 'ir-criar') telaCriar();
  else if (act === 'ir-entrar') telaEntrar();
  else if (act === 'ja-confirmei') {
    await user.reload();
    if (user.emailVerified) handleUser(user); else alert('Ainda não confirmado. Confira seu e-mail (inclusive a caixa de spam).');
  }
  else if (act === 'reenviar') { await sendEmailVerification(user).catch(() => {}); alert('E-mail de confirmação reenviado.'); }
  else if (act === 'sair') { if (await confirmarTema('Sair da conta?')) { cache = {}; signOut(auth); } }
  else if (act === 'novo-convite') telaConvidar();
  else if (act === 'relatorio') abrirRelatorio(uid);
  else if (act === 'rel-atualizar') { if (atual) abrirRelatorio(atual); }
  else if (act === 'filtro-prom') { filtroPromotor = b.dataset.f; telaPrincipal(); }
  else if (act === 'ordem-prom') { ordemPromotores = b.dataset.o; telaPrincipal(); }
  else if (act === 'filtros-toggle') { painelFiltros = !painelFiltros; telaPrincipal(); }
  else if (act === 'fixar') alternarFixado(b.dataset.uid);
  else if (act === 'sol-aprovar-todas') aprovarTodas();
  else if (act === 'periodo-rel') { periodoRel = Number(b.dataset.d); abrirRelatorio(atual); }
  else if (act === 'rota') abrirRota(uid);
  else if (act === 'renomear') renomear(uid);
  else if (act === 'planilha') baixarPlanilha(uid);
  else if (act === 'remover') remover(uid);
  else if (act === 'config') telaConfig('');
  else if (act === 'solicitacoes') telaSolicitacoes();
  else if (act === 'rel-semanal') baixarRelatorioSemanal();
  else if (act === 'rel-mensal') baixarRelatorioMensal();
  else if (act === 'janela-ranking') { janelaRanking = Number(b.dataset.dias || 7); if (ultimoResumo) renderResumoTabela(ultimoResumo.ordenados, ultimoResumo.hoje); }
  else if (act === 'rel-planilha') baixarPlanilhaEquipe();
  else if (act === 'rel-informativos') baixarInformativos();
  else if (act === 'ativar-notif') ativarNotificacoes();
  else if (act === 'sol-aprovar') responderSolicitacao(b.dataset.id, 'aprovada');
  else if (act === 'sol-ordem') { ordemSol = b.dataset.o; telaSolicitacoes(); }
  else if (act === 'sol-recusar') responderSolicitacao(b.dataset.id, 'recusada');
  else if (act === 'config-sub') telaConfig(b.dataset.sub);
  else if (act === 'pagamentos-tentar') { listaPagamentos = null; pagamentosErro = false; telaConfig('pagamentos'); }
  else if (act === 'validades-tentar') { listaValidades = null; validadesErro = false; telaConfig('validades'); }
  else if (act === 'validades-janela') { janelaValidades = Number(b.dataset.janela); telaConfig('validades'); }
  else if (act === 'equipe-hoje') { promotores.forEach(p => delete cache[p.uid]); telaEquipeHoje(); }
  else if (act === 'convites') telaConvites();
  else if (act === 'reenviar-expirados') reenviarExpirados();
  else if (act === 'redefinir-senha') resetSenha(email);
  else if (act === 'esqueci') esqueciSenha();
  else if (act === 'trocar-perfil') mostrarEscolhaPerfil();
  else if (act === 'plano') telaPlanos();
  else if (act === 'plano-pagar') pagarPlano();
  else if (act === 'contraste-alternar') { const on = localStorage.getItem('agencia_contraste') !== '1'; localStorage.setItem('agencia_contraste', on ? '1' : '0'); document.documentElement.classList.toggle('contraste', on); telaConfig(); }
  else if (act === 'compacta-alternar') { const on = localStorage.getItem('agencia_compacta') !== '1'; localStorage.setItem('agencia_compacta', on ? '1' : '0'); document.body.classList.toggle('compacta', on); telaConfig(); }
  else if (act === 'instalar') alert('No Chrome do celular, toque nos três pontos e em "Adicionar à tela inicial".');
  else if (act === 'termos') window.open('termos.html', '_blank');
  else if (act === 'privacidade') window.open('politica-de-privacidade.html?tema=escuro', '_blank');
  else if (act === 'excluir-conta') excluirConta();
  else if (act === 'compartilhar-resumo') compartilharResumo();
  else if (act === 'tema-alternar') { localStorage.setItem('agencia_tema', localStorage.getItem('agencia_tema') === 'claro' ? 'escuro' : 'claro'); aplicarTemaAg(); telaConfig(); }
  else if (act === 'texto-alternar') { localStorage.setItem('agencia_texto_grande', localStorage.getItem('agencia_texto_grande') === '1' ? '0' : '1'); aplicarTamanhoTexto(); telaConfig(); }
  else if (act === 'imprimir-equipe') imprimirEquipe();
  else if (act === 'reenviar-convite') reenviarConvite(b.dataset.email);
  else if (act === 'remover-convite') removerConvite(b.dataset.email, b.dataset.codigo);
  else if (act === 'aba-convite') telaConvidar('', '', b.dataset.aba);
  else if (act === 'copiar-link-convite') copiarLinkConvite();
  else if (act === 'compartilhar-convite') compartilharConvite(b.dataset.codigo);
  else if (act === 'marcas-agencia') telaMarcasAgencia();
  else if (act === 'marcas-promotor') telaMarcasPromotor(uid);
  else if (act === 'logo-marca') escolherLogoMarca(b.dataset.nome);
  else if (act === 'rem-marca') salvarMarcasAgencia(marcasAgencia().filter(m => m !== b.dataset.nome));
  else if (act === 'voz') iniciarVoz();
  else if (act === 'voltar-tela') voltarTela();
  else if (act === 'voltar') telaPrincipal();
  else if (act === 'mes') { mes = new Date(mes.getFullYear(), mes.getMonth() + Number(b.dataset.n), 1); rotaRender(null); }
  else if (act === 'dia') rotaRender(b.dataset.dia);
});


// Botão "voltar ao topo" quando a lista é longa
(() => {
  const b = document.createElement('button');
  b.id = 'topo-btn';
  b.setAttribute('aria-label', 'Voltar ao topo');
  b.textContent = '↑';
  b.style.cssText = 'position:fixed;right:16px;bottom:96px;z-index:90;width:44px;height:44px;border-radius:9999px;background:#f59e0b;color:#000;font-weight:900;font-size:18px;display:none';
  b.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  document.body.appendChild(b);
  window.addEventListener('scroll', () => { b.style.display = window.scrollY > 400 ? 'block' : 'none'; }, { passive: true });
})();

// Pesquisa de solicitações pela loja (atualiza ao sair do campo ou tocar em enter)
document.addEventListener('change', (e) => {
  if (e.target && e.target.id === 'busca-sol') { buscaSol = e.target.value; telaSolicitacoes(); }
});
