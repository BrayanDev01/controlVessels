<script>
import { list, pointer, update, uploadFile } from '../../services/checklistApi.js';
import {
    criticidadeInfo,
    formatDate,
    fromParseDate,
    statusPlanoSeverity,
    toParseDate,
} from '../../utils/checklistUtils.js';
import EvidenceGallery from './EvidenceGallery.vue';

export default {
    components: { EvidenceGallery },
    props: {
        visible: Boolean,
        plan: { type: Object, default: null },
    },
    emits: ['update:visible', 'reGet'],
    data() {
        return {
            userInfos: JSON.parse(localStorage.getItem('loggedUser')),
            form: null,
            saving: false,
            uploading: { evidenciaAntes: false, evidenciaDepois: false },
        };
    },
    computed: {
        concluido() {
            return this.form?.status === 'Concluído';
        },
    },
    watch: {
        visible(v) {
            if (!v || !this.plan) return;
            const p = JSON.parse(JSON.stringify(this.plan));
            this.form = {
                ...p,
                prazo: fromParseDate(p.prazo),
                evidenciaAntes: p.evidenciaAntes || [],
                evidenciaDepois: p.evidenciaDepois || [],
            };
        },
    },
    methods: {
        criticidadeInfo,
        formatDate,
        statusPlanoSeverity,
        async onUpload(event, campo) {
            this.uploading[campo] = true;
            try {
                for (const file of event.files) {
                    this.form[campo].push(await uploadFile(file));
                }
            } catch (error) {
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: 'Falha ao enviar arquivo', life: 4000 });
            } finally {
                this.uploading[campo] = false;
            }
        },
        validarConclusao() {
            const f = this.form;
            if (!f.descricaoProblema?.trim()) return 'Descreva o problema.';
            if (!f.acaoProposta?.trim()) return 'Descreva a ação tomada.';
            if (!f.responsavel?.trim()) return 'Informe o responsável.';
            if (!f.registroAntes?.trim()) return 'Preencha o registro do ANTES.';
            if (!f.evidenciaAntes.length) return 'Anexe pelo menos uma evidência do ANTES.';
            if (!f.registroDepois?.trim()) return 'Preencha o registro do DEPOIS.';
            if (!f.evidenciaDepois.length) return 'Anexe pelo menos uma evidência do DEPOIS.';
            return null;
        },
        async save(concluir = false) {
            if (concluir) {
                const erro = this.validarConclusao();
                if (erro) {
                    this.$toast.add({ severity: 'warn', summary: 'Não é possível concluir', detail: erro, life: 4500 });
                    return;
                }
            }
            this.saving = true;
            const f = this.form;
            const body = {
                descricaoProblema: f.descricaoProblema || '',
                causaRaiz: f.causaRaiz || '',
                acaoProposta: f.acaoProposta || '',
                responsavel: f.responsavel || '',
                prazo: toParseDate(f.prazo),
                registroAntes: f.registroAntes || '',
                evidenciaAntes: f.evidenciaAntes,
                registroDepois: f.registroDepois || '',
                evidenciaDepois: f.evidenciaDepois,
                status: concluir ? 'Concluído' : (f.acaoProposta?.trim() ? 'Em andamento' : 'Aberto'),
            };
            if (concluir) {
                body.dataConclusao = toParseDate(new Date());
                body.concluidoPor = this.userInfos?.name || this.userInfos?.username || '';
            }
            try {
                await update('ChecklistActionPlan', f.objectId, body);
                if (concluir) await this.verificarLiberacao();
                this.$toast.add({
                    severity: 'success',
                    summary: 'Sucesso!',
                    detail: concluir ? 'Plano de ação concluído' : 'Plano de ação salvo',
                    life: 3000,
                });
                this.$emit('reGet');
                this.close();
            } catch (error) {
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: error?.response?.data?.error || 'Erro ao salvar plano', life: 4000 });
            } finally {
                this.saving = false;
            }
        },
        // Se todos os planos do checklist estiverem concluídos, libera o objeto.
        async verificarLiberacao() {
            const execId = this.form.execution?.objectId;
            if (!execId) return;
            const pendentes = await list('ChecklistActionPlan', {
                where: JSON.stringify({ execution: pointer('ChecklistExecution', execId), status: { $ne: 'Concluído' } }),
                limit: 1,
            });
            if (!pendentes.length) {
                await update('ChecklistExecution', execId, {
                    status: 'Liberado após ação',
                    dataLiberacao: toParseDate(new Date()),
                });
                this.$toast.add({
                    severity: 'info',
                    summary: 'Liberado',
                    detail: `Todas as ações concluídas — ${this.form.objeto} liberado.`,
                    life: 6000,
                });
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
        header="Plano de ação"
        :style="{ width: '75vw' }"
        :breakpoints="{ '960px': '98vw' }"
    >
        <div v-if="form" class="plan">
            <div class="infoSideMap">
                <div class="infoBlock">
                    <span class="infoTitle">Checklist</span>
                    <span class="infoAnswer">{{ form.checklistName }}</span>
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Objeto</span>
                    <span class="infoAnswer">{{ form.objeto }}</span>
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Item</span>
                    <span class="infoAnswer">{{ form.itemLabel }}</span>
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Resposta dada</span>
                    <span class="infoAnswer">{{ form.respostaDada }}</span>
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Criticidade</span>
                    <Tag :value="criticidadeInfo(form.criticidade).label" :severity="criticidadeInfo(form.criticidade).severity" />
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Status</span>
                    <Tag :value="form.status" :severity="statusPlanoSeverity(form.status)" />
                </div>
                <div class="infoBlock">
                    <span class="infoTitle">Aberto em</span>
                    <span class="infoAnswer">{{ formatDate(form.createdAt, true) }}</span>
                </div>
                <div class="infoBlock" v-if="concluido">
                    <span class="infoTitle">Concluído</span>
                    <span class="infoAnswer">{{ formatDate(form.dataConclusao, true) }} — {{ form.concluidoPor }}</span>
                </div>
            </div>

            <!-- 1. Identificação -->
            <section class="card">
                <div class="stepTitle"><span class="step">1</span> Identificação do problema</div>
                <div class="grid2">
                    <div class="field">
                        <label>Descrição do problema *</label>
                        <Textarea v-model="form.descricaoProblema" rows="3" autoResize :disabled="concluido" />
                    </div>
                    <div class="field">
                        <label>Causa raiz</label>
                        <Textarea v-model="form.causaRaiz" rows="3" autoResize :disabled="concluido" />
                    </div>
                </div>
            </section>

            <!-- 2. Antes -->
            <section class="card before">
                <div class="stepTitle"><span class="step">2</span> Registro do ANTES</div>
                <div class="field">
                    <label>Como estava *</label>
                    <Textarea v-model="form.registroAntes" rows="2" autoResize :disabled="concluido" />
                </div>
                <div class="uploadRow" v-if="!concluido">
                    <FileUpload
                        mode="basic"
                        :auto="true"
                        customUpload
                        multiple
                        accept="image/*,application/pdf"
                        :maxFileSize="15000000"
                        chooseLabel="Anexar evidência (antes)"
                        :disabled="uploading.evidenciaAntes"
                        @uploader="onUpload($event, 'evidenciaAntes')"
                    />
                    <i v-if="uploading.evidenciaAntes" class="pi pi-spin pi-spinner"></i>
                </div>
                <EvidenceGallery :files="form.evidenciaAntes" :removable="!concluido" @remove="form.evidenciaAntes.splice($event, 1)" />
            </section>

            <!-- 3. Ação -->
            <section class="card">
                <div class="stepTitle"><span class="step">3</span> Tratamento</div>
                <div class="field">
                    <label>Ação tomada / proposta *</label>
                    <Textarea v-model="form.acaoProposta" rows="3" autoResize :disabled="concluido" />
                </div>
                <div class="grid2">
                    <div class="field">
                        <label>Responsável *</label>
                        <InputText v-model="form.responsavel" :disabled="concluido" />
                    </div>
                    <div class="field">
                        <label>Prazo</label>
                        <Calendar v-model="form.prazo" dateFormat="dd/mm/yy" showIcon :disabled="concluido" />
                    </div>
                </div>
            </section>

            <!-- 4. Depois -->
            <section class="card after">
                <div class="stepTitle"><span class="step">4</span> Registro do DEPOIS</div>
                <div class="field">
                    <label>Como ficou *</label>
                    <Textarea v-model="form.registroDepois" rows="2" autoResize :disabled="concluido" />
                </div>
                <div class="uploadRow" v-if="!concluido">
                    <FileUpload
                        mode="basic"
                        :auto="true"
                        customUpload
                        multiple
                        accept="image/*,application/pdf"
                        :maxFileSize="15000000"
                        chooseLabel="Anexar evidência (depois)"
                        :disabled="uploading.evidenciaDepois"
                        @uploader="onUpload($event, 'evidenciaDepois')"
                    />
                    <i v-if="uploading.evidenciaDepois" class="pi pi-spin pi-spinner"></i>
                </div>
                <EvidenceGallery :files="form.evidenciaDepois" :removable="!concluido" @remove="form.evidenciaDepois.splice($event, 1)" />
            </section>
        </div>

        <template #footer>
            <Button label="Fechar" class="rejectButton" @click="close" />
            <template v-if="form && !concluido">
                <Button label="Salvar" icon="pi pi-save" class="rejectButton" :loading="saving" @click="save(false)" />
                <Button label="Concluir ação" icon="pi pi-check" class="acceptButton" :loading="saving" @click="save(true)" />
            </template>
        </template>
    </Dialog>
</template>

<style scoped>
.plan {
    display: flex;
    flex-direction: column;
    gap: 14px;
}
.infoSideMap {
    box-shadow: 10px 10px 16px -9px rgba(0, 0, 0, 0.2);
    border-radius: 10px;
    border: 1px solid rgb(230, 230, 230);
    display: flex;
    flex-wrap: wrap;
    gap: 24px;
    padding: 16px;
}
.infoBlock {
    display: flex;
    flex-direction: column;
    gap: 4px;
}
.infoTitle {
    color: gray;
    font-size: 0.85rem;
}
.infoAnswer {
    font-weight: bolder;
}
.card {
    border: 1px solid rgb(230, 230, 230);
    border-radius: 10px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
}
.card.before {
    border-left: 6px solid #ef4444;
}
.card.after {
    border-left: 6px solid #22c55e;
}
.stepTitle {
    font-size: large;
    font-weight: bolder;
    display: flex;
    align-items: center;
    gap: 10px;
}
.step {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background-color: var(--secondary-color-gc);
    color: var(--primary-color-gc);
    display: flex;
    align-items: center;
    justify-content: center;
}
.grid2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
}
.field {
    display: flex;
    flex-direction: column;
    gap: 6px;
}
.uploadRow {
    display: flex;
    align-items: center;
    gap: 8px;
}
.acceptButton {
    background-color: var(--secondary-color-gc);
    border: none;
    color: var(--primary-color-gc);
    font-weight: bold;
}
.rejectButton {
    background-color: var(--white-gc);
    border: 1px solid var(--primary-color-gc);
    color: var(--primary-color-gc);
}
@media (max-width: 800px) {
    .grid2 { grid-template-columns: 1fr; }
}
</style>
