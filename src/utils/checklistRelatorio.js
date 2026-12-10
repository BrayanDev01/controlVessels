// Relatório do checklist em PDF.
// Monta uma página formatada para A4 e abre a janela de impressão do navegador
// (destino "Salvar como PDF"). Não depende de biblioteca extra e as fotos do
// Back4app carregam normalmente.
import logoUrl from '../assets/qualifix_black.png';
import {
    criticidadeInfo,
    formatDate,
    nomeUsuario,
    planoLabel,
    prazoInfo,
    tipoAvaliado,
    valorLegivel,
} from './checklistUtils.js';

const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const isImagem = (f) => (f?.type || '').startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)(\?|$)/i.test(f?.url || '');

const COR_CRIT = { BAIXA: '#2563eb', 'MÉDIA': '#d97706', ALTA: '#dc2626' };

function fotos(lista, comImagens, max = 4) {
    const arquivos = (lista || []).filter((f) => f && f.url);
    if (!arquivos.length) return '';
    if (!comImagens) return `<div class="muted">${arquivos.length} foto(s)</div>`;
    const imgs = arquivos.filter(isImagem);
    const outros = arquivos.filter((f) => !isImagem(f));
    let html = '<div class="fotos">';
    html += imgs
        .slice(0, max)
        .map((f) => `<img src="${esc(f.url)}" alt="${esc(f.name)}" />`)
        .join('');
    if (imgs.length > max) html += `<span class="muted">+${imgs.length - max} foto(s)</span>`;
    html += '</div>';
    if (outros.length) html += `<div class="muted">Anexos: ${outros.map((f) => esc(f.name)).join(', ')}</div>`;
    return html;
}

function tagCrit(c) {
    const info = criticidadeInfo(c);
    if (!info.value) return '';
    return `<span class="tag" style="background:${COR_CRIT[info.label] || '#6b7280'}">${esc(info.label)}</span>`;
}

function celulaResposta(r, comImagens) {
    if (!r) return '<td class="muted">—</td>';
    let html = `<td class="${r.naoConforme ? 'nc' : ''}">`;
    html += `<b>${esc(valorLegivel(r))}</b>`;
    if (r.planoId) html += ` <span class="muted">NC ${esc(planoLabel(r))}</span>`;
    if (r.obs) html += `<div class="obs">${esc(r.obs)}</div>`;
    html += fotos(r.evidencias, comImagens, 3);
    html += '</td>';
    return html;
}

function blocoPasso(n, nome, d) {
    if (!d) return `<div class="passo vazio"><h3>Passo ${n} — ${nome}</h3><div class="muted">Não realizado</div></div>`;
    const nc = d.ncPorCriticidade || {};
    return `
    <div class="passo">
      <h3>Passo ${n} — ${nome}</h3>
      <table class="kv">
        <tr><td>Executado por</td><td>${esc(d.executadoPor)}</td></tr>
        <tr><td>Localidade</td><td>${esc(d.localidade)}</td></tr>
        <tr><td>Data / hora</td><td>${esc(formatDate(d.data, true))}</td></tr>
        <tr><td>Resultado</td><td><b>${esc(d.resultado)}</b></td></tr>
        <tr><td>Não conformidades</td><td>ALTA ${nc.alta || 0} · MÉDIA ${nc.media || 0} · BAIXA ${nc.baixa || 0}</td></tr>
      </table>
      ${d.obs ? `<div class="obs">Obs.: ${esc(d.obs)}</div>` : ''}
    </div>`;
}

export function montarRelatorioHtml(execution, planos, { comImagens = true, usuario = null } = {}) {
    const e = execution;
    const p1 = e.passo1 || {};
    const p2 = e.passo2 || null;
    const lp = e.liberacaoPendencia;
    const mapaP2 = Object.fromEntries((p2?.respostas || []).map((r) => [r.id, r]));
    const geradoEm = formatDate(new Date(), true);

    const linhas = (p1.respostas || [])
        .map(
            (r, i) => `
        <tr>
          <td class="num">${i + 1}</td>
          <td><b>${esc(r.label)}</b><div>${tipoAvaliado(r.tipo) ? tagCrit(r.criticidade) : ''}</div></td>
          ${celulaResposta(r, comImagens)}
          ${celulaResposta(mapaP2[r.id], comImagens)}
        </tr>`
        )
        .join('');

    const ncs = (planos || [])
        .map((p) => {
            const prazo = prazoInfo(p);
            let html = `
        <tr class="ncrow">
          <td><b>${esc(planoLabel(p))}</b></td>
          <td>${esc(p.itemLabel)}</td>
          <td>${tagCrit(p.criticidade)}</td>
          <td>${esc(p.passo || 1)}</td>
          <td>${esc(p.status)}</td>
          <td>${prazo ? esc(prazo.texto) : '—'}</td>
        </tr>
        <tr class="ncdet"><td></td><td colspan="5">
          <div><b>Problema:</b> ${esc(p.descricaoProblema || p.respostaDada || '-')}</div>
          ${p.comentarioDepois ? `<div><b>O que foi feito:</b> ${esc(p.comentarioDepois)}</div>` : ''}
          ${p.enviadoPor ? `<div class="muted">Tratada por ${esc(p.enviadoPor)} em ${esc(formatDate(p.enviadoEm, true))}</div>` : ''}
          ${p.aprovadoPor ? `<div class="muted">Aprovada por ${esc(p.aprovadoPor)} em ${esc(formatDate(p.aprovadoEm, true))}</div>` : ''}
          ${p.status === 'Reprovado' && p.motivoReprovacao ? `<div class="muted">Reprovada: ${esc(p.motivoReprovacao)}</div>` : ''}`;
            if (comImagens) {
                html += `<div class="antesdepois">
            <div><div class="muted">ANTES</div>${fotos(p.evidenciaAntes, true, 3) || '<span class="muted">—</span>'}</div>
            <div><div class="muted">DEPOIS</div>${fotos(p.evidenciaDepois, true, 3) || '<span class="muted">—</span>'}</div>
          </div>`;
            }
            return html + '</td></tr>';
        })
        .join('');

    const historico = (e.historico || [])
        .map((h) => `<li><span class="muted">${esc(formatDate(h.em, true))}</span> — <b>${esc(h.por)}</b>: ${esc(h.acao)}</li>`)
        .join('');

    const titulo = `Checklist ${e.objeto || ''} ${formatDate(e.dataChegada || p1.data).replaceAll('/', '-')}`;

    return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8" /><title>${esc(titulo)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #111827; margin: 0; }
  header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #222c56; padding-bottom: 8px; margin-bottom: 12px; }
  header img { height: 38px; }
  header .t { text-align: right; }
  header h1 { font-size: 16px; margin: 0; color: #222c56; }
  h2 { font-size: 13px; color: #222c56; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; margin: 16px 0 8px; }
  h3 { font-size: 12px; margin: 0 0 6px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px 16px; }
  .grid div span { display: block; color: #6b7280; font-size: 10px; }
  .grid div b { font-size: 12px; }
  .passos { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .passo { border: 1px solid #e5e7eb; border-radius: 6px; padding: 8px; }
  .passo.vazio { background: #f9fafb; }
  table { width: 100%; border-collapse: collapse; }
  .kv td { padding: 2px 4px; }
  .kv td:first-child { color: #6b7280; width: 40%; }
  .resp th, .resp td, .ncs th, .ncs td { border: 1px solid #e5e7eb; padding: 5px; vertical-align: top; text-align: left; }
  .resp th, .ncs th { background: #f3f4f6; font-size: 10px; }
  .resp tr, .ncs tr { page-break-inside: avoid; }
  td.num { width: 24px; text-align: center; }
  td.nc { background: #fef2f2; }
  .ncs .ncdet td { border-top: none; background: #fafafa; }
  .tag { display: inline-block; color: #fff; border-radius: 4px; padding: 1px 6px; font-size: 9px; font-weight: bold; margin-top: 2px; }
  .muted { color: #6b7280; font-size: 10px; }
  .obs { margin-top: 3px; color: #374151; }
  .fotos { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
  .fotos img { width: 90px; height: 90px; object-fit: cover; border: 1px solid #e5e7eb; border-radius: 4px; }
  .antesdepois { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 4px; }
  .banner { border: 1px solid #bfdbfe; background: #eff6ff; border-radius: 6px; padding: 8px; margin-top: 8px; }
  ul.hist { margin: 0; padding-left: 16px; }
  ul.hist li { margin: 2px 0; }
  footer { margin-top: 16px; border-top: 1px solid #e5e7eb; padding-top: 6px; color: #6b7280; font-size: 9px; display: flex; justify-content: space-between; }
</style></head>
<body>
  <header>
    <img src="${esc(new URL(logoUrl, window.location.href).href)}" alt="Qualifix" />
    <div class="t"><h1>Relatório de Checklist</h1><div class="muted">Gerado em ${esc(geradoEm)}${comImagens ? '' : ' · sem imagens'}</div></div>
  </header>

  <div class="grid">
    <div><span>Checklist</span><b>${esc(e.templateName)}</b></div>
    <div><span>Embarcação / Objeto</span><b>${esc(e.objeto)}</b></div>
    <div><span>Status</span><b>${esc(e.status)}</b></div>
    <div><span>Chegada</span><b>${esc(formatDate(e.dataChegada || p1.data, true))}</b></div>
    <div><span>Saída</span><b>${esc(formatDate(e.dataSaida || p2?.data, true))}</b></div>
    <div><span>Liberado em</span><b>${esc(formatDate(e.dataLiberacao, true))}</b></div>
  </div>

  ${
      lp && lp.status !== 'Cancelada'
          ? `<div class="banner"><b>Liberação pelo gestor — ${esc(lp.status)}</b><br />
       Gestor: ${esc(lp.gestorNome)} (${esc(lp.gestorEmail)}) · Solicitado por ${esc(lp.solicitadoPor)} em ${esc(formatDate(lp.solicitadoEm, true))}<br />
       Justificativa: ${esc(lp.justificativa)}
       ${lp.assinadoPor ? `<br />Assinado por ${esc(lp.assinadoPor)} em ${esc(formatDate(lp.assinadoEm, true))}` : ''}
       ${lp.motivoRecusa ? `<br />Recusado: ${esc(lp.motivoRecusa)}` : ''}</div>`
          : ''
  }

  <h2>Passos</h2>
  <div class="passos">${blocoPasso(1, 'Chegada', e.passo1)}${blocoPasso(2, 'Saída', p2)}</div>

  <h2>Respostas</h2>
  <table class="resp">
    <thead><tr><th>#</th><th>Item</th><th>Passo 1 — Chegada</th><th>Passo 2 — Saída</th></tr></thead>
    <tbody>${linhas}</tbody>
  </table>

  <h2>Não conformidades (${(planos || []).length})</h2>
  ${
      (planos || []).length
          ? `<table class="ncs"><thead><tr><th>Nº</th><th>Item</th><th>Criticidade</th><th>Passo</th><th>Status</th><th>Prazo</th></tr></thead><tbody>${ncs}</tbody></table>`
          : '<div class="muted">Nenhuma não conformidade.</div>'
  }

  ${historico ? `<h2>Histórico</h2><ul class="hist">${historico}</ul>` : ''}

  <footer>
    <span>Qualifix — ${esc(e.templateName)} — ${esc(e.objeto)}</span>
    <span>${usuario ? `Exportado por ${esc(nomeUsuario(usuario))}` : ''}</span>
  </footer>
</body></html>`;
}

/** Abre a impressão do relatório (destino "Salvar como PDF"). Espera as fotos carregarem. */
export async function imprimirRelatorio(html) {
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();

    const imgs = Array.from(doc.images);
    await Promise.race([
        Promise.all(
            imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((ok) => { img.onload = ok; img.onerror = ok; })))
        ),
        new Promise((ok) => setTimeout(ok, 20000)), // não espera para sempre por uma foto lenta
    ]);

    // o nome sugerido do PDF é o título da página
    const tituloOriginal = document.title;
    document.title = doc.title;
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    document.title = tituloOriginal;
    setTimeout(() => iframe.remove(), 60000);
}
