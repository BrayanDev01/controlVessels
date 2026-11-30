<script>
import { create, pointer, uploadFile } from '../../services/checklistApi.js';
import {
    OPCOES_CONFORMIDADE,
    avaliarChecklist,
    criticidadeInfo,
    isNaoConforme,
    itensParaPlanoDeAcao,
    resultadoSeverity,
    tipoAvaliado,
    toParseDate,
    valorLegivel,
} from '../../utils/checklistUtils.js';
import EvidenceGallery from './EvidenceGallery.vue';
import SelectButton from 'primevue/selectbutton';

export default {
    components: { EvidenceGallery, SelectButton },
    props: {
        visible: Boolean,
        template: { type: Object, default: null },
    },
    emits: ['update:visible', 'reGet', 'saved'],
    data() {
        const user = JSON.parse(localStorage.getItem('loggedUser'));
        return {
            userInfos: user,
            executadoPor: '',
            dataExecucao: new Date(),
            obs: '',
            respostas: [],
            opcoesConformidade: OPCOES_CONFORMIDADE,
            saving: false,
            uploading: {},
        };
    },
    computed: {
        avaliacao() {
            const rs = this.respostas.map((r) => ({ ...r, naoConforme: isNaoConforme(r, r.valor) }));
            return avaliarChecklist(rs, this.template?.limiteCritico || 0);
        },
        bloqueado() {
            return this.avaliacao.status === 'Bloqueado';
        },
        respondidos() {
            return this.respostas.filter((r) => !this.vazio(r.valor)).length;
        },
    },
    watch: {
        visible(v) {
            if (!v || !this.template) return;
            this.executadoPor = this.userInfos?.name || this.userInfos?.username || '';
            this.dataExecucao = new Date();
            this.obs = '';
            this.respostas = (this.template.items || []).map((item) => ({
                ...JSON.parse(JSON.stringify(item)),
                valor: item.tipo === 'foto' ? [] : null,
                obs: '',
                evidencias: [],
            }));
        },
    },
    methods: {
        isAvaliado: tipoAvaliado,
        criticidadeInfo,
        resultadoSeverity,
        isNC(r) {
            return isNaoConforme(r, r.valor);
        },
        vazio(v) {
            return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
        },
        faixaTexto(r) {
            const u = r.unidade ? ` ${r.unidade}` : '';
            if (r.min != null && r.max != null) return `Aceitável: ${r.min} a ${r.max}${u}`;
            if (r.min != null) return `Aceitável: ≥ ${r.min}${u}`;
            if (r.max != null) return `Aceitável: ≤ ${r.max}${u}`;
            return '';
        },
        async onUpload(event, r, campo) {
            const key = r.id + campo;
            this.uploading = { ...this.uploading, [key]: true };
            try {
                for (const file of event.files) {
                    const saved = await uploadFile(file);
                    r[campo].push(saved);
                }
            } catch (error) {
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: 'Falha ao enviar arquivo', life: 4000 });
            } finally {
                this.uploading = { ...this.uploading, [key]: false };
            }
        },
        validate() {
            if (!this.executadoPor.trim()) return 'Informe quem executou o checklist.';
            for (const [idx, r] of this.respostas.entries()) {
                if (r.obrigatorio && this.vazio(r.valor)) return `Responda o item ${idx + 1}: "${r.label}".`;
                if (this.isNC(r) && r.criticidade === 'critico' && !r.obs.trim()) {
                    return `Descreva a não conformidade do item crítico ${idx + 1}: "${r.label}".`;
                }
            }
            return null;
        },
        async save() {
            const erro = this.validate();
            if (erro) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: erro, life: 4000 });
                return;
            }
            this.saving = true;
            try {
                const respostas = this.respostas.map((r) => ({
                    ...r,
                    valor: r.tipo === 'data' && r.valor ? new Date(r.valor).toISOString() : r.valor,
                    naoConforme: this.isNC(r),
                    obs: (r.obs || '').trim(),
                }));
                const av = avaliarChecklist(respostas, this.template.limiteCritico || 0);

                const execucao = await create('ChecklistExecution', {
                    template: pointer('ChecklistTemplate', this.template.objectId),
                    templateName: this.template.name,
                    objeto: this.template.objeto,
                    executadoPor: this.executadoPor.trim(),
                    dataExecucao: toParseDate(this.dataExecucao),
                    respostas,
                    totalItens: respostas.length,
                    obs: this.obs.trim(),
                    ...av,
                });

                if (av.status === 'Bloqueado') {
                    const itens = itensParaPlanoDeAcao(respostas);
                    await Promise.all(
                        itens.map((r) =>
                            create('ChecklistActionPlan', {
                                execution: pointer('ChecklistExecution', execucao.objectId),
                                template: pointer('ChecklistTemplate', this.template.objectId),
                                checklistName: this.template.name,
                                objeto: this.template.objeto,
                                itemId: r.id,
                                itemLabel: r.label,
                                criticidade: r.criticidade,
                                respostaDada: valorLegivel(r),
                                descricaoProblema: r.obs,
                                causaRaiz: '',
                                acaoProposta: '',
                                responsavel: '',
                                prazo: null,
                                status: 'Aberto',
                                registroAntes: r.obs,
                                evidenciaAntes: r.evidencias || [],
                                registroDepois: '',
                                evidenciaDepois: [],
                                abertoPor: this.executadoPor.trim(),
                            })
                        )
                    );
                    this.$toast.add({
                        severity: 'error',
                        summary: 'Checklist CRÍTICO',
                        detail: `${this.template.objeto} NÃO pode sair. ${itens.length} plano(s) de ação aberto(s).`,
                        life: 7000,
                    });
                } else {
                    this.$toast.add({ severity: 'success', summary: 'Sucesso!', detail: `Checklist registrado — ${av.resultado}`, life: 4000 });
                }

                this.$emit('saved', av);
                this.$emit('reGet');
                this.close();
            } catch (error) {
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: error?.response?.data?.error || 'Erro ao salvar checklist', life: 4000 });
            } finally {
                this.saving = false;
            }
        },
        close() {
            this.$emit('update:visible', false);
        },
    },
};
</script>

<template>
    <Dialog
        :visible="visible"
        @update:visible="close"
        modal
        maximizable
        :draggable="false"
        :header="template ? `${template.name} — ${template.objeto}` : 'Checklist'"
        :style="{ width: '80vw' }"
        :breakpoints="{ '960px': '98vw' }"
    >
        <div v-if="template" class="fill">
            <!-- Barra de status ao vivo -->
            <div class="statusBar" :class="{ blocked: bloqueado }">
                <div class="statusInfo">
                    <span class="infoTitle">Respondidos</span>
                    <span class="infoAnswer">{{ respondidos }} / {{ respostas.length }}</span>
                </div>
                <div class="statusInfo">
                    <span class="infoTitle">Pontuação</span>
                    <span class="infoAnswer">{{ avaliacao.pontuacao }}</span>
                </div>
                <div class="statusInfo">
                    <span class="infoTitle">Não conformidades</span>
                    <div class="tags">
                        <Tag severity="info" :value="`Leve ${avaliacao.ncPorCriticidade.leve}`" />
                        <Tag severity="warning" :value="`Moderado ${avaliacao.ncPorCriticidade.moderado}`" />
                        <Tag severity="danger" :value="`Crítico ${avaliacao.ncPorCriticidade.critico}`" />
                    </div>
                </div>
                <div class="statusInfo">
                    <span class="infoTitle">Resultado</span>
                    <Tag :value="avaliacao.resultado" :severity="resultadoSeverity(avaliacao.resultado)" />
                </div>
                <div v-if="bloqueado" class="blockMsg">
                    <i class="pi pi-ban"></i> {{ template.objeto }} não pode sair — será aberto plano de ação
                </div>
            </div>

            <section class="card grid3">
                <div class="field">
                    <label>Executado por *</label>
                    <InputText v-model="executadoPor" />
                </div>
                <div class="field">
                    <label>Data / hora</label>
                    <Calendar v-model="dataExecucao" showTime hourFormat="24" dateFormat="dd/mm/yy" />
                </div>
                <div class="field">
                    <label>Objeto</label>
                    <InputText :modelValue="template.objeto" disabled />
                </div>
            </section>

            <section
                v-for="(r, i) in respostas"
                :key="r.id"
                class="itemCard"
                :class="{ nc: isNC(r), ncCritico: isNC(r) && r.criticidade === 'critico' }"
            >
                <div class="itemHead">
                    <span class="itemIndex">{{ i + 1 }}</span>
                    <strong class="grow">{{ r.label }}<span v-if="r.obrigatorio" class="req"> *</span></strong>
                    <Tag
                        v-if="isAvaliado(r.tipo)"
                        :value="criticidadeInfo(r.criticidade).label"
                        :severity="criticidadeInfo(r.criticidade).severity"
                    />
                </div>
                <small v-if="r.ajuda" class="hint"><i class="pi pi-info-circle"></i> {{ r.ajuda }}</small>

                <div class="itemInput">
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
                    <div v-else-if="r.tipo === 'foto'" class="uploadArea">
                        <FileUpload
                            mode="basic"
                            :auto="true"
                            customUpload
                            multiple
                            accept="image/*,application/pdf"
                            :maxFileSize="15000000"
                            chooseLabel="Anexar foto/arquivo"
                            :disabled="uploading[r.id + 'valor']"
                            @uploader="onUpload($event, r, 'valor')"
                        />
                        <i v-if="uploading[r.id + 'valor']" class="pi pi-spin pi-spinner"></i>
                        <EvidenceGallery :files="r.valor" removable @remove="r.valor.splice($event, 1)" />
                    </div>
                </div>

                <!-- Bloco de não conformidade -->
                <div v-if="isNC(r)" class="ncBox">
                    <label>
                        <i class="pi pi-exclamation-triangle"></i> Descreva a não conformidade
                        <span v-if="r.criticidade === 'critico'" class="req">*</span>
                    </label>
                    <Textarea v-model="r.obs" rows="2" autoResize placeholder="O que foi encontrado?" />
                    <div class="uploadArea">
                        <FileUpload
                            mode="basic"
                            :auto="true"
                            customUpload
                            multiple
                            accept="image/*,application/pdf"
                            :maxFileSize="15000000"
                            chooseLabel="Evidência (antes)"
                            :disabled="uploading[r.id + 'evidencias']"
                            @uploader="onUpload($event, r, 'evidencias')"
                        />
                        <i v-if="uploading[r.id + 'evidencias']" class="pi pi-spin pi-spinner"></i>
                    </div>
                    <EvidenceGallery :files="r.evidencias" removable @remove="r.evidencias.splice($event, 1)" />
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
            <Button label="Cancelar" class="rejectButton" @click="close" />
            <Button
                :label="bloqueado ? 'Finalizar (CRÍTICO)' : 'Finalizar checklist'"
                :icon="bloqueado ? 'pi pi-ban' : 'pi pi-check'"
                :class="bloqueado ? 'dangerButton' : 'acceptButton'"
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
.grid3 {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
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
    transition: background-color 0.2s;
}
.itemCard.nc {
    background: #fffbeb;
    border-color: #fcd34d;
}
.itemCard.ncCritico {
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
.uploadArea {
    display: flex;
    flex-direction: column;
    gap: 6px;
}
.ncBox {
    margin-left: 40px;
    padding: 10px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.7);
    display: flex;
    flex-direction: column;
    gap: 8px;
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
@media (max-width: 800px) {
    .grid3 { grid-template-columns: 1fr; }
    .itemInput, .ncBox { padding-left: 0; margin-left: 0; }
    .selectInput { min-width: 100%; }
}
</style>