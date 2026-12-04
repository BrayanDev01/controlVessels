<script>
import { apiError, callFunction, list, uploadFile } from '../../services/checklistApi.js';
import {
    OPCOES_CONFORMIDADE,
    avaliarChecklist,
    STATUS_EXEC,
    criticidadeInfo,
    formatDate,
    fotoObrigatoria,
    isNaoConforme,
    statusPlanoSeverity,
    nomeUsuario,
    normCrit,
    resultadoSeverity,
    tipoAvaliado,
    valorLegivel,
    vazio,
} from '../../utils/checklistUtils.js';
import EvidenceGallery from './EvidenceGallery.vue';
import SelectButton from 'primevue/selectbutton';

const MSG_SAIR = 'Você vai perder todas as respostas e fotos já preenchidas neste checklist.\n\nDeseja realmente sair?';

export default {
    components: { EvidenceGallery, SelectButton },
    props: {
        visible: Boolean,
        passo: { type: Number, default: 1 },
        template: { type: Object, default: null }, // passo 1
        execution: { type: Object, default: null }, // passo 2
    },
    emits: ['update:visible', 'saved'],
    data() {
        return {
            userInfos: JSON.parse(localStorage.getItem('loggedUser')),
            executadoPor: '',
            pendenciasHerdadas: [],
            loadingPendencias: false,
            objetoId: null,
            localidadeId: null,
            localidades: [],
            obs: '',
            respostas: [],
            respostasPasso1: {},
            opcoesConformidade: OPCOES_CONFORMIDADE,
            saving: false,
            uploading: {},
        };
    },
    computed: {
        titulo() {
            const nome = this.passo === 1 ? this.template?.name : this.execution?.templateName;
            return `${nome || 'Checklist'} — Passo ${this.passo} (${this.passo === 1 ? 'Chegada' : 'Saída'})`;
        },
        objetosOptions() {
            return this.template?.objetos || [];
        },
        limiteCritico() {
            return this.template?.limiteCritico || 0;
        },
        avaliacao() {
            const rs = this.respostas.map((r) => ({ ...r, naoConforme: isNaoConforme(r, r.valor) }));
            return avaliarChecklist(rs, this.limiteCritico);
        },
        pendenciaPorItem() {
            return Object.fromEntries(this.pendenciasHerdadas.map((p) => [p.itemId, p]));
        },
        respondidos() {
            return this.respostas.filter((r) => this.itemCompleto(r)).length;
        },
    },
    watch: {
        objetoId() {
            if (this.visible && this.passo === 1) this.getPendenciasHerdadas();
        },
        visible(v) {
            if (v) {
                this.init();
                document.addEventListener('keydown', this.onKeydown);
            } else {
                document.removeEventListener('keydown', this.onKeydown);
            }
        },
    },
    methods: {
        isAvaliado: tipoAvaliado,
        criticidadeInfo,
        resultadoSeverity,
        valorLegivel,
        async init() {
            this.pendenciasHerdadas = [];
            this.executadoPor = nomeUsuario(this.userInfos);
            this.obs = '';
            this.getLocalidades();

            let itens = [];
            if (this.passo === 1) {
                itens = this.template?.items || [];
                this.objetoId = this.objetosOptions.length === 1 ? this.objetosOptions[0].objectId : null;
                this.getPendenciasHerdadas();
                this.localidadeId = null;
                this.respostasPasso1 = {};
            } else {
                const p1 = this.execution?.passo1 || {};
                itens = (p1.respostas || []).map(({ valor, naoConforme, obs, evidencias, ...item }) => item);
                this.localidadeId = p1.localidadeId || null;
                this.respostasPasso1 = Object.fromEntries((p1.respostas || []).map((r) => [r.id, r]));
            }
            this.respostas = itens.map((item) => ({
                ...JSON.parse(JSON.stringify(item)),
                criticidade: item.criticidade ? normCrit(item.criticidade) : null,
                valor: null,
                obs: '',
                evidencias: [],
            }));
        },
        async getLocalidades() {
            try {
                this.localidades = await list('ChecklistLocalidade', { where: JSON.stringify({ ativo: { $ne: false } }), order: 'nome' });
            } catch (error) {
                console.log(error);
            }
        },
        formatDate,
        statusPlanoSeverity,
        isNC(r) {
            return isNaoConforme(r, r.valor);
        },
        precisaFoto(r) {
            return fotoObrigatoria(r, r.valor);
        },
        itemCompleto(r) {
            const respondeu = r.tipo === 'foto' || !r.obrigatorio || !vazio(r.valor);
            const fotoOk = !this.precisaFoto(r) || r.evidencias.length > 0;
            return respondeu && fotoOk && (!this.isNC(r) || r.obs.trim());
        },
        /** Planos ainda abertos de checklists desta embarcação que foram liberados com pendência */
        async getPendenciasHerdadas() {
            this.pendenciasHerdadas = [];
            const objeto = this.objetosOptions.find((o) => o.objectId === this.objetoId);
            if (!objeto) return;
            this.loadingPendencias = true;
            try {
                const planos = await list('ChecklistActionPlan', {
                    where: JSON.stringify({
                        status: { $ne: 'Aprovado' },
                        $or: [{ objetoId: objeto.objectId }, { objeto: objeto.nome }],
                    }),
                    include: 'execution',
                    order: 'createdAt',
                });
                this.pendenciasHerdadas = planos.filter((p) => p.execution?.status === STATUS_EXEC.LIB_PEND);
            } catch (error) {
                console.log(error);
            } finally {
                this.loadingPendencias = false;
            }
        },
        faixaTexto(r) {
            const u = r.unidade ? ` ${r.unidade}` : '';
            if (r.min != null && r.max != null) return `Aceitável: ${r.min} a ${r.max}${u}`;
            if (r.min != null) return `Aceitável: ≥ ${r.min}${u}`;
            if (r.max != null) return `Aceitável: ≤ ${r.max}${u}`;
            return '';
        },
        async onUpload(event, r) {
            this.uploading = { ...this.uploading, [r.id]: true };
            try {
                for (const file of event.files) r.evidencias.push(await uploadFile(file));
            } catch (error) {
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error, 'Falha ao enviar foto'), life: 4000 });
            } finally {
                this.uploading = { ...this.uploading, [r.id]: false };
            }
        },
        validate() {
            if (this.passo === 1 && !this.objetoId) return 'Selecione a embarcação / objeto.';
            if (!this.executadoPor.trim()) return 'Informe quem executou o checklist.';
            if (!this.localidadeId) return 'Selecione a localidade.';
            for (const [idx, r] of this.respostas.entries()) {
                const n = `item ${idx + 1} ("${r.label}")`;
                if (r.obrigatorio && r.tipo !== 'foto' && vazio(r.valor)) return `Responda o ${n}.`;
                if (this.precisaFoto(r) && !r.evidencias.length) return `Anexe a foto do ${n}.`;
                if (this.isNC(r) && !r.obs.trim()) return `Descreva a não conformidade do ${n}.`;
            }
            return null;
        },
        async save() {
            const erro = this.validate();
            if (erro) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: erro, life: 4500 });
                return;
            }
            this.saving = true;
            try {
                const localidade = this.localidades.find((l) => l.objectId === this.localidadeId);
                const res = await callFunction('checklistRegistrarPasso', {
                    passo: this.passo,
                    templateId: this.template?.objectId,
                    executionId: this.execution?.objectId,
                    objetoId: this.objetoId,
                    localidadeId: this.localidadeId,
                    localidade: localidade?.nome || '',
                    executadoPor: this.executadoPor.trim(),
                    obs: this.obs.trim(),
                    respostas: this.respostas.map((r) => ({
                        id: r.id,
                        valor: r.tipo === 'data' && r.valor ? new Date(r.valor).toISOString() : r.valor,
                        obs: r.obs.trim(),
                        evidencias: r.evidencias,
                    })),
                });

                if (res.planos > 0 || res.transferidos > 0) {
                    const partes = [];
                    if (res.planos) partes.push(`${res.planos} plano(s) de ação aberto(s)`);
                    if (res.transferidos) partes.push(`${res.transferidos} pendência(s) herdada(s) assumida(s)`);
                    this.$toast.add({
                        severity: 'error',
                        summary: `Passo ${this.passo} bloqueado`,
                        detail: `${partes.join(' e ')}. ${this.passo === 1 ? 'O passo 2' : 'A liberação'} depende da aprovação da Qualidade.`,
                        life: 8000,
                    });
                } else {
                    this.$toast.add({ severity: 'success', summary: 'Sucesso!', detail: `Passo ${this.passo} registrado — ${res.resultado}`, life: 4000 });
                }
                this.$emit('saved', res);
                this.close();
            } catch (error) {
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error, 'Erro ao salvar checklist'), life: 5000 });
            } finally {
                this.saving = false;
            }
        },
        // ---- proteção contra fechar sem querer (ESC, X, Cancelar) ----
        onKeydown(e) {
            // ESC de um Dropdown/Calendar aberto já foi tratado pelo próprio componente
            if (e.key !== 'Escape' || !this.visible || e.defaultPrevented) return;
            e.preventDefault();
            this.pedirFechar();
        },
        pedirFechar() {
            if (this.saving) return;
            if (!this.temDados() || window.confirm(MSG_SAIR)) this.close();
        },
        temDados() {
            return !!this.obs.trim() || this.respostas.some((r) => !vazio(r.valor) || (r.obs || '').trim() || r.evidencias.length);
        },
        close() {
            this.$emit('update:visible', false);
        },
    },
    beforeUnmount() {
        document.removeEventListener('keydown', this.onKeydown);
    },
};
</script>

<template>
    <Dialog
        :visible="visible"
        @update:visible="pedirFechar"
        :closeOnEscape="false"
        modal
        maximizable
        :draggable="false"
        :header="titulo"
        :style="{ width: '80vw' }"
        :breakpoints="{ '960px': '98vw' }"
    >
        <div class="fill">
            <!-- Barra de status ao vivo -->
            <div class="statusBar" :class="{ blocked: avaliacao.bloqueado }">
                <div class="statusInfo">
                    <span class="infoTitle">Completos</span>
                    <span class="infoAnswer">{{ respondidos }} / {{ respostas.length }}</span>
                </div>
                <div class="statusInfo">
                    <span class="infoTitle">Pontuação</span>
                    <span class="infoAnswer">{{ avaliacao.pontuacao }}</span>
                </div>
                <div class="statusInfo">
                    <span class="infoTitle">Não conformidades</span>
                    <div class="tags">
                        <Tag severity="info" :value="`BAIXA ${avaliacao.ncPorCriticidade.baixa}`" />
                        <Tag severity="warning" :value="`MÉDIA ${avaliacao.ncPorCriticidade.media}`" />
                        <Tag severity="danger" :value="`ALTA ${avaliacao.ncPorCriticidade.alta}`" />
                    </div>
                </div>
                <div class="statusInfo">
                    <span class="infoTitle">Resultado</span>
                    <Tag :value="avaliacao.resultado" :severity="resultadoSeverity(avaliacao.resultado)" />
                </div>
                <div v-if="avaliacao.bloqueado" class="blockMsg">
                    <i class="pi pi-ban"></i> Será bloqueado e aberto plano de ação
                </div>
            </div>

            <section class="card grid4">
                <div class="field">
                    <label>Embarcação / Objeto *</label>
                    <Dropdown
                        v-if="passo === 1"
                        v-model="objetoId"
                        :options="objetosOptions"
                        optionLabel="nome"
                        optionValue="objectId"
                        placeholder="Selecione"
                    />
                    <InputText v-else :modelValue="execution?.objeto" disabled />
                </div>
                <div class="field">
                    <label>Executado por *</label>
                    <InputText v-model="executadoPor" />
                </div>
                <div class="field">
                    <label>Localidade *</label>
                    <Dropdown
                        v-model="localidadeId"
                        :options="localidades"
                        optionLabel="nome"
                        optionValue="objectId"
                        placeholder="Selecione"
                        filter
                        emptyMessage="Cadastre na aba Cadastros"
                    />
                </div>
                <div class="field">
                    <label>Passo</label>
                    <InputText :modelValue="passo === 1 ? '1 — Chegada' : '2 — Saída'" disabled />
                </div>
            </section>

            <section v-if="passo === 1 && pendenciasHerdadas.length" class="herdadas">
                <div class="herdadasHead">
                    <i class="pi pi-exclamation-triangle"></i>
                    <div>
                        <b>{{ pendenciasHerdadas.length }} pendência(s) em aberto desta embarcação</b><br />
                        <small>
                            Ela saiu da última vez com liberação do gestor. Essas pendências passam para este checklist
                            (sem abrir plano novo) e o passo 2 só libera depois que a Qualidade aprovar.
                        </small>
                    </div>
                </div>
                <div v-for="p in pendenciasHerdadas" :key="p.objectId" class="herdadaRow">
                    <Tag :value="criticidadeInfo(p.criticidade).label" :severity="criticidadeInfo(p.criticidade).severity" />
                    <div class="grow">
                        <b>{{ p.itemLabel }}</b> — {{ p.descricaoProblema || p.respostaDada }}
                        <div class="hint">
                            Aberto em {{ formatDate(p.createdAt) }}
                            <template v-if="p.execution?.liberacaoPendencia?.gestorNome">
                                · liberado por {{ p.execution.liberacaoPendencia.gestorNome }}
                            </template>
                        </div>
                    </div>
                    <Tag :value="p.status" :severity="statusPlanoSeverity(p.status)" />
                    <EvidenceGallery v-if="p.evidenciaAntes?.length" :files="p.evidenciaAntes.slice(0, 2)" />
                </div>
            </section>

            <section
                v-for="(r, i) in respostas"
                :key="r.id"
                class="itemCard"
                :class="{ nc: isNC(r), ncAlta: isNC(r) && r.criticidade === 'alta', done: itemCompleto(r) && !isNC(r) }"
            >
                <div class="itemHead">
                    <span class="itemIndex">{{ i + 1 }}</span>
                    <strong class="grow">{{ r.label }}<span v-if="r.obrigatorio" class="req"> *</span></strong>
                    <Tag v-if="passo === 1 && pendenciaPorItem[r.id]" value="Pendência herdada" severity="danger" icon="pi pi-history" />
                    <Tag
                        v-if="isAvaliado(r.tipo)"
                        :value="criticidadeInfo(r.criticidade).label"
                        :severity="criticidadeInfo(r.criticidade).severity"
                    />
                </div>
                <small v-if="r.ajuda" class="hint"><i class="pi pi-info-circle"></i> {{ r.ajuda }}</small>

                <div v-if="passo === 2 && respostasPasso1[r.id]" class="passo1Ref" :class="{ wasNC: respostasPasso1[r.id].naoConforme }">
                    <i class="pi pi-history"></i>
                    No passo 1: <b>{{ valorLegivel(respostasPasso1[r.id]) }}</b>
                    <span v-if="respostasPasso1[r.id].naoConforme"> — {{ respostasPasso1[r.id].obs }}</span>
                </div>

                <div class="itemInput" v-if="r.tipo !== 'foto'">
                    <SelectButton
                        v-if="r.tipo === 'conformidade'"
                        v-model="r.valor"
                        :options="opcoesConformidade"
                        optionLabel="label"
                        optionValue="value"
                    />
                    <Dropdown
                        v-else-if="r.tipo === 'select'"
                        v-model="r.valor"
                        :options="r.opcoes"
                        optionLabel="label"
                        optionValue="label"
                        placeholder="Selecione"
                        showClear
                        class="selectInput"
                    />
                    <div v-else-if="r.tipo === 'numero'" class="inline">
                        <InputNumber v-model="r.valor" :maxFractionDigits="4" />
                        <span v-if="r.unidade">{{ r.unidade }}</span>
                        <small class="hint">{{ faixaTexto(r) }}</small>
                    </div>
                    <InputText v-else-if="r.tipo === 'texto'" v-model="r.valor" class="grow" />
                    <Textarea v-else-if="r.tipo === 'textarea'" v-model="r.valor" rows="3" autoResize class="grow" />
                    <Calendar v-else-if="r.tipo === 'data'" v-model="r.valor" dateFormat="dd/mm/yy" />
                </div>

                <div v-if="isNC(r)" class="ncBox">
                    <label><i class="pi pi-exclamation-triangle"></i> Descreva a não conformidade <span class="req">*</span></label>
                    <Textarea v-model="r.obs" rows="2" autoResize placeholder="O que foi encontrado?" />
                </div>

                <div class="photoBox" :class="{ missing: precisaFoto(r) && !r.evidencias.length }">
                    <div class="inline">
                        <FileUpload
                            mode="basic"
                            :auto="true"
                            customUpload
                            multiple
                            accept="image/*"
                            :maxFileSize="15000000"
                            :chooseLabel="isNC(r) ? 'Foto da não conformidade *' : precisaFoto(r) ? 'Foto (evidência) *' : 'Foto (opcional)'"
                            :disabled="uploading[r.id]"
                            @uploader="onUpload($event, r)"
                        />
                        <i v-if="uploading[r.id]" class="pi pi-spin pi-spinner"></i>
                        <small v-if="precisaFoto(r) && !r.evidencias.length" class="req">Foto obrigatória</small>
                        <small v-else-if="!precisaFoto(r) && !r.evidencias.length" class="hint">Resposta positiva — foto dispensada</small>
                    </div>
                    <EvidenceGallery v-if="r.evidencias.length" :files="r.evidencias" removable @remove="r.evidencias.splice($event, 1)" />
                </div>
            </section>

            <section class="card">
                <div class="field">
                    <label>Observações gerais</label>
                    <Textarea v-model="obs" rows="2" autoResize />
                </div>
            </section>
        </div>

        <template #footer>
            <Button label="Cancelar" class="rejectButton" @click="pedirFechar" />
            <Button
                :label="avaliacao.bloqueado ? `Finalizar passo ${passo} (CRÍTICO)` : `Finalizar passo ${passo}`"
                :icon="avaliacao.bloqueado ? 'pi pi-ban' : 'pi pi-check'"
                :class="avaliacao.bloqueado ? 'dangerButton' : 'acceptButton'"
                :loading="saving"
                @click="save"
            />
        </template>
    </Dialog>
</template>

<style scoped>
.fill {
    display: flex;
    flex-direction: column;
    gap: 14px;
}
.statusBar {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 24px;
    padding: 12px 16px;
    border-radius: 10px;
    background: #f0fdf4;
    border: 1px solid #bbf7d0;
}
.statusBar.blocked {
    background: #fef2f2;
    border-color: #fecaca;
}
.statusInfo {
    display: flex;
    flex-direction: column;
    gap: 4px;
}
.infoTitle {
    color: gray;
    font-size: 0.8rem;
}
.infoAnswer {
    font-weight: bolder;
    font-size: larger;
}
.tags {
    display: flex;
    gap: 4px;
}
.blockMsg {
    color: #b91c1c;
    font-weight: bold;
    margin-left: auto;
}
.card {
    border: 1px solid rgb(230, 230, 230);
    border-radius: 10px;
    padding: 16px;
}
.grid4 {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 16px;
}
.field {
    display: flex;
    flex-direction: column;
    gap: 6px;
}
.itemCard {
    border: 1px solid rgb(225, 225, 225);
    border-radius: 10px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
}
.itemCard.done {
    border-color: #86efac;
}
.itemCard.nc {
    background: #fffbeb;
    border-color: #fcd34d;
}
.itemCard.ncAlta {
    background: #fef2f2;
    border-color: #f87171;
}
.itemHead {
    display: flex;
    align-items: center;
    gap: 10px;
}
.itemIndex {
    min-width: 30px;
    height: 30px;
    border-radius: 50%;
    background-color: var(--secondary-color-gc);
    color: var(--primary-color-gc);
    font-weight: bold;
    display: flex;
    align-items: center;
    justify-content: center;
}
.grow {
    flex: 1;
}
.req {
    color: #ef4444;
}
.hint {
    color: gray;
}
.passo1Ref {
    margin-left: 40px;
    font-size: 0.85rem;
    color: #4b5563;
    background: #f3f4f6;
    border-radius: 6px;
    padding: 6px 10px;
}
.passo1Ref.wasNC {
    background: #fee2e2;
    color: #991b1b;
}
.itemInput {
    display: flex;
    padding-left: 40px;
}
.selectInput {
    min-width: 280px;
}
.inline {
    display: flex;
    align-items: center;
    gap: 8px;
}
.ncBox,
.photoBox {
    margin-left: 40px;
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.photoBox {
    padding: 8px;
    border-radius: 8px;
    border: 1px dashed #d1d5db;
}
.photoBox.missing {
    border-color: #fca5a5;
}
.acceptButton {
    background-color: var(--secondary-color-gc);
    border: none;
    color: var(--primary-color-gc);
    font-weight: bold;
}
.dangerButton {
    background-color: #dc2626;
    border: none;
    color: white;
    font-weight: bold;
}
.rejectButton {
    background-color: var(--white-gc);
    border: 1px solid var(--primary-color-gc);
    color: var(--primary-color-gc);
}
.herdadas {
    border: 1px solid #fca5a5;
    background: #fef2f2;
    border-radius: 10px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
}
.herdadasHead {
    display: flex;
    gap: 10px;
    color: #991b1b;
}
.herdadasHead .pi {
    font-size: 1.4rem;
}
.herdadaRow {
    display: flex;
    align-items: center;
    gap: 10px;
    background: #fff;
    border-radius: 8px;
    padding: 8px 10px;
}
@media (max-width: 900px) {
    .grid4 { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 600px) {
    .grid4 { grid-template-columns: 1fr; }
    .itemInput, .ncBox, .photoBox, .passo1Ref { padding-left: 0; margin-left: 0; }
    .selectInput { min-width: 100%; }
}
</style>
