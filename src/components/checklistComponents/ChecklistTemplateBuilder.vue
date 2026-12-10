<script>
import { apiError, create, list, update, uploadFile } from '../../services/checklistApi.js';
import { CRITICIDADES, TIPOS_CAMPO, normCrit, nomeUsuario, tipoAvaliado, uid, ptCheckbox, ptSwitch } from '../../utils/checklistUtils.js';
import EvidenceGallery from './EvidenceGallery.vue';
import SelectButton from 'primevue/selectbutton';
import MultiSelect from 'primevue/multiselect';
import Checkbox from 'primevue/checkbox';
import InputSwitch from 'primevue/inputswitch';

const MSG_SAIR = 'Você vai perder as alterações feitas neste checklist.\n\nDeseja realmente sair?';

function emptyForm() {
    return { objectId: null, name: '', objetosIds: [], descricao: '', limiteCritico: 0, ativo: true, items: [] };
}

export default {
    components: { SelectButton, MultiSelect, Checkbox, InputSwitch, EvidenceGallery },
    props: {
        visible: Boolean,
        template: { type: Object, default: null },
    },
    emits: ['update:visible', 'reGet'],
    data() {
        return {
            userInfos: JSON.parse(localStorage.getItem('loggedUser')),
            form: emptyForm(),
            criticidades: CRITICIDADES,
            tiposCampo: TIPOS_CAMPO,
            objetosOptions: [],
            uploadingRef: {},
            snapshot: '',
            saving: false,
        };
    },
    computed: {
        pontuacaoMaxima() {
            return this.form.items
                .filter((i) => tipoAvaliado(i.tipo))
                .reduce((acc, i) => acc + (CRITICIDADES.find((c) => c.value === i.criticidade)?.peso || 0), 0);
        },
    },
    watch: {
        async visible(v) {
            if (!v) {
                document.removeEventListener('keydown', this.onKeydown);
                return;
            }
            document.addEventListener('keydown', this.onKeydown);
            this.getObjetos();
            if (this.template) {
                const t = JSON.parse(JSON.stringify(this.template));
                this.form = {
                    objectId: t.objectId,
                    name: t.name || '',
                    objetosIds: (t.objetos || []).map((o) => o.objectId),
                    descricao: t.descricao || '',
                    limiteCritico: t.limiteCritico || 0,
                    ativo: t.ativo !== false,
                    items: (t.items || []).map((i) => ({
                        ...this.novoItem(i.tipo),
                        ...i,
                        criticidade: i.criticidade ? normCrit(i.criticidade) : 'baixa',
                    })),
                };
            } else {
                this.form = emptyForm();
            }
            this.snapshot = JSON.stringify(this.form);
        },
    },
    methods: {
        ptCheckbox,
        ptSwitch,
        isAvaliado: tipoAvaliado,
        async getObjetos() {
            try {
                this.objetosOptions = await list('ChecklistObjeto', { where: JSON.stringify({ ativo: { $ne: false } }), order: 'nome' });
            } catch (error) {
                console.log(error);
            }
        },
        novoItem(tipo = 'conformidade') {
            return {
                id: uid(),
                label: '',
                tipo,
                criticidade: 'baixa',
                obrigatorio: true,
                dispensaFotoSeConforme: false,
                ajuda: '',
                fotoReferencia: [],
                opcoes: tipo === 'select'
                    ? [{ label: 'OK', naoConforme: false }, { label: 'Com defeito', naoConforme: true }]
                    : [],
                min: null,
                max: null,
                unidade: '',
            };
        },
        async onUploadReferencia(event, item) {
            this.uploadingRef = { ...this.uploadingRef, [item.id]: true };
            try {
                if (!item.fotoReferencia) item.fotoReferencia = [];
                for (const file of event.files) item.fotoReferencia.push(await uploadFile(file));
            } catch (error) {
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error, 'Falha ao enviar foto'), life: 4000 });
            } finally {
                this.uploadingRef = { ...this.uploadingRef, [item.id]: false };
            }
        },
        addItem(tipo) {
            this.form.items.push(this.novoItem(tipo));
        },
        removeItem(i) {
            this.form.items.splice(i, 1);
        },
        duplicateItem(i) {
            const copy = JSON.parse(JSON.stringify(this.form.items[i]));
            copy.id = uid();
            copy.label = `${copy.label} (cópia)`;
            this.form.items.splice(i + 1, 0, copy);
        },
        moveItem(i, dir) {
            const j = i + dir;
            if (j < 0 || j >= this.form.items.length) return;
            const items = this.form.items;
            [items[i], items[j]] = [items[j], items[i]];
        },
        onTipoChange(item) {
            if (item.tipo === 'select' && (!item.opcoes || item.opcoes.length < 2)) {
                item.opcoes = [{ label: 'OK', naoConforme: false }, { label: 'Com defeito', naoConforme: true }];
            }
        },
        validate() {
            if (!this.form.name.trim()) return 'Informe o nome do checklist.';
            if (!this.form.objetosIds.length) return 'Selecione em quais embarcações/objetos o checklist pode ser usado.';
            if (!this.form.items.length) return 'Adicione pelo menos um item.';
            for (const [idx, item] of this.form.items.entries()) {
                const n = idx + 1;
                if (!item.label.trim()) return `O item ${n} está sem pergunta.`;
                if (item.tipo === 'select') {
                    const validas = item.opcoes.filter((o) => o.label.trim());
                    if (validas.length < 2) return `O item ${n} (seleção) precisa de pelo menos 2 opções.`;
                    const nomes = validas.map((o) => o.label.trim());
                    if (new Set(nomes).size !== nomes.length) return `O item ${n} tem opções repetidas.`;
                }
                if (item.tipo === 'numero' && item.min !== null && item.max !== null && item.min > item.max) {
                    return `No item ${n}, o mínimo é maior que o máximo.`;
                }
            }
            return null;
        },
        limparItem(item) {
            const base = {
                id: item.id,
                label: item.label.trim(),
                tipo: item.tipo,
                criticidade: tipoAvaliado(item.tipo) ? item.criticidade : null,
                obrigatorio: !!item.obrigatorio,
                dispensaFotoSeConforme: tipoAvaliado(item.tipo) ? !!item.dispensaFotoSeConforme : false,
                fotoReferencia: item.fotoReferencia || [],
                ajuda: (item.ajuda || '').trim(),
            };
            if (item.tipo === 'select') {
                base.opcoes = item.opcoes
                    .filter((o) => o.label.trim())
                    .map((o) => ({ label: o.label.trim(), naoConforme: !!o.naoConforme }));
            }
            if (item.tipo === 'numero') {
                base.min = item.min;
                base.max = item.max;
                base.unidade = (item.unidade || '').trim();
            }
            return base;
        },
        async save() {
            const erro = this.validate();
            if (erro) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: erro, life: 4000 });
                return;
            }
            this.saving = true;
            const objetos = this.objetosOptions
                .filter((o) => this.form.objetosIds.includes(o.objectId))
                .map((o) => ({ objectId: o.objectId, nome: o.nome }));
            const body = {
                name: this.form.name.trim(),
                objetos,
                descricao: this.form.descricao.trim(),
                ativo: this.form.ativo,
                items: this.form.items.map(this.limparItem),
            };
            try {
                if (this.form.objectId) {
                    await update('ChecklistTemplate', this.form.objectId, body);
                } else {
                    await create('ChecklistTemplate', {
                        ...body,
                        createdBy: nomeUsuario(this.userInfos),
                    });
                }
                this.$toast.add({ severity: 'success', summary: 'Sucesso!', detail: 'Checklist salvo', life: 3000 });
                this.$emit('reGet');
                this.close();
            } catch (error) {
                console.log(error);
                this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error, 'Erro ao salvar checklist'), life: 4000 });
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
            return JSON.stringify(this.form) !== this.snapshot;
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
        :header="form.objectId ? 'Editar checklist' : 'Novo checklist'"
        :style="{ width: '85vw' }"
        :breakpoints="{ '960px': '98vw' }"
    >
        <div class="builder">
            <!-- Informações gerais -->
            <section class="card">
                <div class="titleForm">Informações gerais</div>
                <div class="grid2">
                    <div class="field">
                        <label>Nome do checklist *</label>
                        <InputText v-model="form.name" placeholder="Ex.: Checklist de saída" />
                    </div>
                    <div class="field">
                        <label>Embarcações / Objetos *</label>
                        <MultiSelect
                            v-model="form.objetosIds"
                            :options="objetosOptions"
                            optionLabel="nome"
                            optionValue="objectId"
                            display="chip"
                            filter
                            placeholder="Onde este checklist pode ser usado"
                            emptyMessage="Cadastre em Embarcações e Localidades"
                        />
                    </div>
                </div>
                <div class="field">
                    <label>Descrição</label>
                    <Textarea v-model="form.descricao" rows="2" autoResize />
                </div>
                <div class="inline">
                    <InputSwitch v-model="form.ativo" inputId="tplAtivo" :binary="true" />
                    <label for="tplAtivo">Checklist ativo (disponível para a operação)</label>
                </div>
            </section>

            <!-- Itens -->
            <section class="card">
                <div class="sectionHeader">
                    <div class="titleForm">Itens do checklist ({{ form.items.length }})</div>
                    <div class="legend">
                        <Tag severity="danger" value="ALTA bloqueia" />
                        <Tag severity="warning" value="MÉDIA bloqueia" />
                        <Tag severity="info" value="BAIXA: NC com prazo de 120 dias" />
                    </div>
                </div>

                <div v-if="!form.items.length" class="empty">
                    Nenhum item ainda. Use os botões abaixo para adicionar.
                </div>

                <div
                    v-for="(item, i) in form.items"
                    :key="item.id"
                    class="itemCard"
                    :class="isAvaliado(item.tipo) ? 'crit-' + item.criticidade : 'crit-info'"
                >
                    <div class="itemTop">
                        <span class="itemIndex">{{ i + 1 }}</span>
                        <InputText v-model="item.label" placeholder="Pergunta / item a verificar" class="grow" />
                        <Dropdown
                            v-model="item.tipo"
                            :options="tiposCampo"
                            optionLabel="label"
                            optionValue="value"
                            @change="onTipoChange(item)"
                            class="tipoDropdown"
                        />
                        <div class="itemActions">
                            <Button icon="pi pi-arrow-up" text rounded :disabled="i === 0" @click="moveItem(i, -1)" />
                            <Button icon="pi pi-arrow-down" text rounded :disabled="i === form.items.length - 1" @click="moveItem(i, 1)" />
                            <Button icon="pi pi-copy" text rounded @click="duplicateItem(i)" />
                            <Button icon="pi pi-trash" text rounded severity="danger" @click="removeItem(i)" />
                        </div>
                    </div>

                    <div class="itemConfig">
                        <div class="field" v-if="isAvaliado(item.tipo)">
                            <label>Criticidade</label>
                            <SelectButton
                                v-model="item.criticidade"
                                :options="criticidades"
                                optionLabel="label"
                                optionValue="value"
                                :allowEmpty="false"
                            />
                        </div>
                        <div v-else class="hint"><i class="pi pi-info-circle"></i> Campo informativo — não entra na pontuação.</div>

                        <div class="inline">
                            <Checkbox v-model="item.obrigatorio" :binary="true" :inputId="'obr' + item.id" :pt="ptCheckbox(item.obrigatorio)" />
                            <label :for="'obr' + item.id">Obrigatório</label>
                        </div>
                        <div class="inline" v-if="isAvaliado(item.tipo)">
                            <Checkbox
                                v-model="item.dispensaFotoSeConforme"
                                :binary="true"
                                :inputId="'df' + item.id"
                                :pt="ptCheckbox(item.dispensaFotoSeConforme)"
                            />
                            <label :for="'df' + item.id">Não exigir foto quando a resposta for positiva</label>
                        </div>
                    </div>

                    <!-- Config: select -->
                    <div v-if="item.tipo === 'select'" class="subConfig">
                        <label>Opções — marque as que representam <b>não conformidade</b></label>
                        <div v-for="(op, j) in item.opcoes" :key="j" class="optionRow">
                            <InputText v-model="op.label" placeholder="Opção" class="grow" />
                            <Checkbox v-model="op.naoConforme" :binary="true" :inputId="'nc' + item.id + j" :pt="ptCheckbox(op.naoConforme)" />
                            <label :for="'nc' + item.id + j" :class="{ ncLabel: op.naoConforme }">Não conforme</label>
                            <Button icon="pi pi-times" text rounded severity="danger" :disabled="item.opcoes.length <= 2" @click="item.opcoes.splice(j, 1)" />
                        </div>
                        <Button label="Adicionar opção" icon="pi pi-plus" text size="small" @click="item.opcoes.push({ label: '', naoConforme: false })" />
                    </div>

                    <!-- Config: número -->
                    <div v-if="item.tipo === 'numero'" class="subConfig grid3">
                        <div class="field">
                            <label>Mínimo aceitável</label>
                            <InputNumber v-model="item.min" :maxFractionDigits="4" placeholder="Sem mínimo" />
                        </div>
                        <div class="field">
                            <label>Máximo aceitável</label>
                            <InputNumber v-model="item.max" :maxFractionDigits="4" placeholder="Sem máximo" />
                        </div>
                        <div class="field">
                            <label>Unidade</label>
                            <InputText v-model="item.unidade" placeholder="Ex.: bar, °C, L" />
                        </div>
                        <small class="hint">Valores fora da faixa contam como não conformidade.</small>
                    </div>

                    <div v-if="item.tipo === 'conformidade'" class="subConfig">
                        <span class="hint">O operador escolhe entre <b>Conforme</b>, <b>Não conforme</b> e <b>N/A</b>. "Não conforme" abre uma não conformidade (NC); "N/A" exige justificativa.</span>
                    </div>

                    <div class="field">
                        <label>Instrução para o operador (opcional)</label>
                        <InputText v-model="item.ajuda" placeholder="Ex.: verificar visualmente o nível no visor" />
                    </div>

                    <div class="field">
                        <label>Foto de referência (opcional) — mostrada ao executor como exemplo</label>
                        <div class="inline">
                            <FileUpload
                                mode="basic"
                                :auto="true"
                                customUpload
                                multiple
                                accept="image/*"
                                :maxFileSize="15000000"
                                chooseLabel="Adicionar foto de referência"
                                :disabled="uploadingRef[item.id]"
                                @uploader="onUploadReferencia($event, item)"
                            />
                            <i v-if="uploadingRef[item.id]" class="pi pi-spin pi-spinner"></i>
                        </div>
                        <EvidenceGallery
                            v-if="item.fotoReferencia?.length"
                            :files="item.fotoReferencia"
                            removable
                            @remove="item.fotoReferencia.splice($event, 1)"
                        />
                    </div>
                </div>

                <div class="addBar">
                    <span class="hint">Adicionar item:</span>
                    <Button
                        v-for="t in tiposCampo"
                        :key="t.value"
                        :label="t.label"
                        :icon="t.icon"
                        outlined
                        size="small"
                        @click="addItem(t.value)"
                    />
                </div>
            </section>
        </div>

        <template #footer>
            <Button label="Cancelar" class="rejectButton" @click="pedirFechar" />
            <Button label="Salvar checklist" icon="pi pi-check" class="acceptButton" :loading="saving" @click="save" />
        </template>
    </Dialog>
</template>

<style scoped>
.builder {
    display: flex;
    flex-direction: column;
    gap: 16px;
}
.card {
    border: 1px solid rgb(230, 230, 230);
    border-radius: 10px;
    padding: 16px;
    box-shadow: 10px 10px 16px -9px rgba(0, 0, 0, 0.15);
    display: flex;
    flex-direction: column;
    gap: 12px;
}
.titleForm {
    font-size: large;
    font-weight: bolder;
}
.grid2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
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
.inline {
    display: flex;
    align-items: center;
    gap: 8px;
}
.hint {
    color: gray;
    font-size: 0.85rem;
}
.sectionHeader {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
}
.legend {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
}
.empty {
    text-align: center;
    color: gray;
    padding: 20px;
    border: 2px dashed rgb(220, 220, 220);
    border-radius: 10px;
}
.itemCard {
    border: 1px solid rgb(225, 225, 225);
    border-left: 6px solid #3b82f6;
    border-radius: 8px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
}
.crit-baixa { border-left-color: #3b82f6; }
.crit-media { border-left-color: #f59e0b; }
.crit-alta { border-left-color: #ef4444; }
.crit-info { border-left-color: #9ca3af; }
.itemTop {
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
.tipoDropdown {
    width: 240px;
}
.itemActions {
    display: flex;
}
.itemConfig {
    display: flex;
    align-items: flex-end;
    gap: 24px;
    flex-wrap: wrap;
}
.subConfig {
    background: #f8f8f8;
    border-radius: 8px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.subConfig.grid3 {
    display: grid;
}
.optionRow {
    display: flex;
    align-items: center;
    gap: 8px;
}
.ncLabel {
    color: #ef4444;
    font-weight: bold;
}
.addBar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding-top: 8px;
    border-top: 1px dashed rgb(220, 220, 220);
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
    .grid3, .grid2 { grid-template-columns: 1fr; }
    .itemTop { flex-wrap: wrap; }
    .tipoDropdown { width: 100%; }
}
</style>
