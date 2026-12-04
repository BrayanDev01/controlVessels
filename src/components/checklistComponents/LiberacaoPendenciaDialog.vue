<script>
import { apiError, callFunction, list } from '../../services/checklistApi.js';
import { formatDate, ptCheckbox, ptSwitch } from '../../utils/checklistUtils.js';
import Checkbox from 'primevue/checkbox';

/**
 * mode = 'solicitar': operador pede a liberação com pendência ao gestor
 * mode = 'assinar'  : gestor confirma com a senha e libera (ou recusa)
 */
export default {
    components: { Checkbox },
    props: {
        visible: Boolean,
        execution: { type: Object, default: null },
        mode: { type: String, default: 'solicitar' },
    },
    emits: ['update:visible', 'reGet'],
    data() {
        return {
            gestoresEmails: [],
            gestorNome: '',
            gestorEmail: null,
            justificativa: '',
            password: '',
            ciente: false,
            recusando: false,
            motivoRecusa: '',
            saving: false,
        };
    },
    computed: {
        lp() {
            return this.execution?.liberacaoPendencia || {};
        },
    },
    watch: {
        visible(v) {
            if (!v) return;
            Object.assign(this, { gestorNome: '', gestorEmail: null, justificativa: '', password: '', ciente: false, recusando: false, motivoRecusa: '' });
            if (this.mode === 'solicitar') this.getGestores();
        },
    },
    methods: {
        ptCheckbox,
        ptSwitch,
        formatDate,
        async getGestores() {
            try {
                const [cfg] = await list('ChecklistConfig', { limit: 1 });
                this.gestoresEmails = cfg?.gestoresEmails || [];
            } catch (error) {
                console.log(error);
            }
        },
        async solicitar() {
            if (!this.gestorNome.trim() || !this.gestorEmail || this.justificativa.trim().length < 10) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: 'Preencha o nome do gestor, o e-mail e a justificativa (mín. 10 caracteres).', life: 4500 });
                return;
            }
            this.saving = true;
            try {
                const res = await callFunction('checklistSolicitarLiberacao', {
                    executionId: this.execution.objectId,
                    gestorNome: this.gestorNome.trim(),
                    gestorEmail: this.gestorEmail,
                    justificativa: this.justificativa.trim(),
                });
                this.$toast.add({
                    severity: res.emailEnviado ? 'success' : 'warn',
                    summary: 'Solicitação enviada',
                    detail: res.emailEnviado
                        ? `${this.gestorNome} foi notificado por e-mail.`
                        : 'Solicitação registrada, mas o e-mail não foi disparado. Avise o gestor e verifique o SMTP.',
                    life: 5000,
                });
                this.$emit('reGet');
                this.close();
            } catch (error) {
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error), life: 5000 });
            } finally {
                this.saving = false;
            }
        },
        async assinar() {
            if (!this.ciente || !this.password) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: 'Marque a declaração e informe sua senha.', life: 4000 });
                return;
            }
            this.saving = true;
            try {
                await callFunction('checklistAssinarLiberacao', { executionId: this.execution.objectId, password: this.password });
                this.$toast.add({ severity: 'success', summary: 'Liberado', detail: `${this.execution.objeto} liberado com pendência.`, life: 5000 });
                this.$emit('reGet');
                this.close();
            } catch (error) {
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error), life: 5000 });
            } finally {
                this.password = '';
                this.saving = false;
            }
        },
        async recusar() {
            if (!this.motivoRecusa.trim()) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: 'Informe o motivo da recusa.', life: 4000 });
                return;
            }
            this.saving = true;
            try {
                await callFunction('checklistRecusarLiberacao', { executionId: this.execution.objectId, motivo: this.motivoRecusa.trim() });
                this.$toast.add({ severity: 'info', summary: 'Recusado', detail: 'A solicitação foi recusada.', life: 4000 });
                this.$emit('reGet');
                this.close();
            } catch (error) {
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error), life: 5000 });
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
        :draggable="false"
        :header="mode === 'solicitar' ? 'Solicitar liberação com pendência' : 'Assinar e liberar com pendência'"
        :style="{ width: '560px' }"
        :breakpoints="{ '640px': '96vw' }"
    >
        <div v-if="execution" class="box">
            <div class="banner">
                <i class="pi pi-exclamation-triangle"></i>
                <div>
                    <b>{{ execution.objeto }}</b> — {{ execution.templateName }}<br />
                    <span>{{ execution.status }}</span>
                </div>
            </div>

            <!-- SOLICITAR -->
            <template v-if="mode === 'solicitar'">
                <div class="field">
                    <label>Nome do gestor *</label>
                    <InputText v-model="gestorNome" placeholder="Quem vai assumir a responsabilidade" />
                </div>
                <div class="field">
                    <label>E-mail do gestor *</label>
                    <Dropdown
                        v-model="gestorEmail"
                        :options="gestoresEmails"
                        placeholder="Selecione"
                        filter
                        emptyMessage="Nenhum e-mail cadastrado (aba Cadastros)"
                    />
                </div>
                <div class="field">
                    <label>Justificativa *</label>
                    <Textarea v-model="justificativa" rows="4" autoResize placeholder="Por que a embarcação precisa sair com pendências?" />
                </div>
            </template>

            <!-- ASSINAR -->
            <template v-else>
                <div class="infoGrid">
                    <span class="infoTitle">Solicitado por</span>
                    <span>{{ lp.solicitadoPor }} em {{ formatDate(lp.solicitadoEm, true) }}</span>
                    <span class="infoTitle">Gestor</span>
                    <span>{{ lp.gestorNome }} ({{ lp.gestorEmail }})</span>
                    <span class="infoTitle">Bloqueado no</span>
                    <span>Passo {{ lp.passo }} — {{ lp.pendentes }} pendência(s) em aberto</span>
                    <span class="infoTitle">Justificativa</span>
                    <span class="pre">{{ lp.justificativa }}</span>
                </div>

                <template v-if="!recusando">
                    <div class="inline">
                        <Checkbox v-model="ciente" :binary="true" inputId="ciente" :pt="ptCheckbox(ciente)" />
                        <label for="ciente">
                            Declaro que assumo a responsabilidade pela saída de <b>{{ execution.objeto }}</b> com as pendências em aberto.
                        </label>
                    </div>
                    <div class="field">
                        <label>Sua senha do Qualifix *</label>
                        <InputText v-model="password" type="password" autocomplete="current-password" @keyup.enter="assinar" />
                    </div>
                </template>
                <div v-else class="field">
                    <label>Motivo da recusa *</label>
                    <Textarea v-model="motivoRecusa" rows="3" autoResize />
                </div>
            </template>
        </div>

        <template #footer>
            <Button label="Cancelar" class="rejectButton" @click="close" />
            <Button v-if="mode === 'solicitar'" label="Enviar solicitação" icon="pi pi-send" class="acceptButton" :loading="saving" @click="solicitar" />
            <template v-else>
                <Button v-if="!recusando" label="Recusar" icon="pi pi-times" class="dangerOutline" @click="recusando = true" />
                <Button v-else label="Confirmar recusa" icon="pi pi-times" class="dangerButton" :loading="saving" @click="recusar" />
                <Button v-if="!recusando" label="Assinar e liberar" icon="pi pi-pencil" class="acceptButton" :loading="saving" @click="assinar" />
            </template>
        </template>
    </Dialog>
</template>

<style scoped>
.box {
    display: flex;
    flex-direction: column;
    gap: 14px;
}
.banner {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 10px 14px;
    border-radius: 8px;
    background: #fef2f2;
    color: #991b1b;
}
.field {
    display: flex;
    flex-direction: column;
    gap: 6px;
}
.inline {
    display: flex;
    align-items: flex-start;
    gap: 10px;
}
.infoGrid {
    display: grid;
    grid-template-columns: 130px 1fr;
    gap: 6px 12px;
    background: #f7f7f7;
    border-radius: 8px;
    padding: 12px;
}
.infoTitle {
    color: gray;
}
.pre {
    white-space: pre-wrap;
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
.dangerButton {
    background-color: #dc2626;
    border: none;
    color: white;
    font-weight: bold;
}
.dangerOutline {
    background: #fff;
    border: 1px solid #dc2626;
    color: #dc2626;
}
</style>
