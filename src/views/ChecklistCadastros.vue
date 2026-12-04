<script>
import MenuBar from '../components/MenuBar.vue';
import { FilterMatchMode } from 'primevue/api';
import InputSwitch from 'primevue/inputswitch';
import { apiError, create, list, remove, update } from '../services/checklistApi.js';
import { TIPOS_OBJETO, formatDate, isQualidade, ptSwitch } from '../utils/checklistUtils.js';

const CONFIG = {
    objeto: {
        className: 'ChecklistObjeto',
        titulo: 'embarcação / objeto',
        placeholder: 'Ex.: Empurrador 01',
    },
    localidade: {
        className: 'ChecklistLocalidade',
        titulo: 'localidade',
        placeholder: 'Ex.: Porto de Manaus',
    },
};

export default {
    components: { MenuBar, InputSwitch },
    data() {
        return {
            userInfos: JSON.parse(localStorage.getItem('loggedUser')),
            activeTab: 0,
            objetos: [],
            localidades: [],
            templates: [],
            loading: true,
            tiposObjeto: TIPOS_OBJETO,
            filtersObjetos: { global: { value: null, matchMode: FilterMatchMode.CONTAINS } },
            filtersLocalidades: { global: { value: null, matchMode: FilterMatchMode.CONTAINS } },

            showDialog: false,
            dialogTipo: 'objeto', // 'objeto' | 'localidade'
            form: { objectId: null, nome: '', tipo: 'Empurrador', ativo: true },
            saving: false,
        };
    },
    computed: {
        canManage() {
            return isQualidade(this.userInfos);
        },
        cfg() {
            return CONFIG[this.dialogTipo];
        },
        dialogHeader() {
            return `${this.form.objectId ? 'Editar' : 'Nova'} ${this.cfg.titulo}`;
        },
    },
    methods: {
        formatDate,
        ptSwitch,
        async load() {
            this.loading = true;
            try {
                const [objetos, localidades, templates] = await Promise.all([
                    list('ChecklistObjeto', { order: 'nome' }),
                    list('ChecklistLocalidade', { order: 'nome' }),
                    list('ChecklistTemplate', { keys: 'name,objetos' }),
                ]);
                this.objetos = objetos;
                this.localidades = localidades;
                this.templates = templates;
            } catch (error) {
                this.erro(error);
            } finally {
                this.loading = false;
            }
        },
        erro(error) {
            console.log(error);
            this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error), life: 4000 });
        },
        /** checklists (modelos) que usam este objeto */
        checklistsDoObjeto(o) {
            return this.templates.filter((t) => (t.objetos || []).some((x) => x.objectId === o.objectId));
        },

        // ---------- Dialog ----------
        abrirNovo(tipo) {
            this.dialogTipo = tipo;
            this.form = { objectId: null, nome: '', tipo: 'Empurrador', ativo: true };
            this.showDialog = true;
        },
        abrirEdicao(tipo, item) {
            this.dialogTipo = tipo;
            this.form = { objectId: item.objectId, nome: item.nome, tipo: item.tipo || 'Outros', ativo: item.ativo !== false };
            this.showDialog = true;
        },
        async salvar() {
            const nome = this.form.nome.trim();
            if (!nome) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: 'Informe o nome.', life: 3000 });
                return;
            }
            const lista = this.dialogTipo === 'objeto' ? this.objetos : this.localidades;
            if (lista.some((i) => i.nome.toLowerCase() === nome.toLowerCase() && i.objectId !== this.form.objectId)) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: 'Já existe um cadastro com esse nome.', life: 3500 });
                return;
            }

            const body = { nome, ativo: this.form.ativo };
            if (this.dialogTipo === 'objeto') body.tipo = this.form.tipo;

            this.saving = true;
            try {
                if (this.form.objectId) {
                    await update(this.cfg.className, this.form.objectId, body);
                    // mantém o nome atualizado nos checklists que usam esta embarcação
                    if (this.dialogTipo === 'objeto') await this.atualizarNomeNosChecklists(this.form.objectId, nome);
                } else {
                    await create(this.cfg.className, body);
                }
                this.$toast.add({ severity: 'success', summary: 'Sucesso!', detail: 'Cadastro salvo', life: 2500 });
                this.showDialog = false;
                this.load();
            } catch (error) {
                this.erro(error);
            } finally {
                this.saving = false;
            }
        },
        async atualizarNomeNosChecklists(objectId, nome) {
            const afetados = this.templates.filter((t) => (t.objetos || []).some((x) => x.objectId === objectId && x.nome !== nome));
            await Promise.all(
                afetados.map((t) =>
                    update('ChecklistTemplate', t.objectId, {
                        objetos: t.objetos.map((x) => (x.objectId === objectId ? { ...x, nome } : x)),
                    })
                )
            );
        },

        // ---------- Ativar / excluir ----------
        async toggleAtivo(tipo, item) {
            try {
                await update(CONFIG[tipo].className, item.objectId, { ativo: item.ativo !== false });
            } catch (error) {
                this.erro(error);
                this.load();
            }
        },
        async excluir(tipo, item) {
            if (tipo === 'objeto') {
                const usados = this.checklistsDoObjeto(item);
                if (usados.length) {
                    this.$toast.add({
                        severity: 'warn',
                        summary: 'Não é possível excluir',
                        detail: `Usado em ${usados.length} checklist(s): ${usados.map((t) => t.name).join(', ')}. Desative em vez de excluir.`,
                        life: 6000,
                    });
                    return;
                }
            }
            if (!window.confirm(`Excluir "${item.nome}"? Checklists já realizados continuam com o nome gravado.`)) return;
            try {
                await remove(CONFIG[tipo].className, item.objectId);
                this.$toast.add({ severity: 'success', summary: 'Sucesso!', detail: 'Excluído', life: 2500 });
                this.load();
            } catch (error) {
                this.erro(error);
            }
        },
    },
    mounted() {
        this.load();
        document.title = 'Cadastros de Checklist | Controle de Embarcação';
    },
};
</script>

<template>
    <Toast></Toast>
    <div class="main">
        <MenuBar></MenuBar>
        <div class="dataCentral">
            <div v-if="!canManage" class="noAccess">
                <i class="pi pi-lock"></i>
                <strong>Somente Qualidade e Administração podem acessar os cadastros.</strong>
            </div>

            <template v-else>
                <div class="buttonsRow">
                    <Button
                        icon="pi pi-arrow-left"
                        label="Voltar para Checklists"
                        class="rejectButton"
                        @click="$router.push('/checklists')"
                    />
                    <Button
                        icon="pi pi-plus"
                        :label="activeTab === 0 ? 'Nova embarcação / objeto' : 'Nova localidade'"
                        class="acceptButton"
                        @click="abrirNovo(activeTab === 0 ? 'objeto' : 'localidade')"
                    />
                </div>

                <TabView v-model:activeIndex="activeTab">
                    <!-- ================= OBJETOS ================= -->
                    <TabPanel>
                        <template #header>
                            <i class="pi pi-box tabIcon"></i>
                            <span>Embarcações / Objetos</span>
                            <Tag :value="objetos.length" severity="info" style="margin-left: 8px" />
                        </template>
                        <DataTable
                            :value="objetos"
                            :loading="loading"
                            dataKey="objectId"
                            v-model:filters="filtersObjetos"
                            :globalFilterFields="['nome', 'tipo']"
                            scrollable
                            scrollHeight="600px"
                            removableSort
                            rowHover
                        >
                            <template #header>
                                <div class="tableHeader">
                                    <FloatLabel>
                                        <InputText id="searchObj" v-model="filtersObjetos['global'].value" />
                                        <label for="searchObj">Pesquisa Global</label>
                                    </FloatLabel>
                                </div>
                            </template>
                            <template #empty>
                                <div class="emptyTable"><strong>Nenhuma embarcação / objeto cadastrado</strong></div>
                            </template>
                            <template #loading>
                                <div class="loadingBox"><span class="loader"></span></div>
                            </template>

                            <Column field="nome" header="Nome" sortable>
                                <template #body="{ data }">
                                    <span :class="{ inativo: data.ativo === false }">{{ data.nome }}</span>
                                </template>
                            </Column>
                            <Column field="tipo" header="Tipo" sortable style="width: 160px">
                                <template #body="{ data }">
                                    <Tag :value="data.tipo || '-'" severity="info" />
                                </template>
                            </Column>
                            <Column header="Usado em">
                                <template #body="{ data }">
                                    <div class="tags">
                                        <Tag v-for="t in checklistsDoObjeto(data)" :key="t.objectId" :value="t.name" severity="secondary" />
                                        <span v-if="!checklistsDoObjeto(data).length" class="hint">Nenhum checklist</span>
                                    </div>
                                </template>
                            </Column>
                            <Column field="createdAt" header="Cadastrado em" sortable style="width: 150px">
                                <template #body="{ data }">{{ formatDate(data.createdAt) }}</template>
                            </Column>
                            <Column header="Ativo" style="width: 90px">
                                <template #body="{ data }">
                                    <InputSwitch v-model="data.ativo" :pt="ptSwitch(data.ativo)" @change="toggleAtivo('objeto', data)" />
                                </template>
                            </Column>
                            <Column header="Ações" style="width: 120px">
                                <template #body="{ data }">
                                    <div class="actions">
                                        <Button icon="pi pi-pencil" rounded text @click="abrirEdicao('objeto', data)" />
                                        <Button icon="pi pi-trash" rounded text severity="danger" @click="excluir('objeto', data)" />
                                    </div>
                                </template>
                            </Column>
                        </DataTable>
                    </TabPanel>

                    <!-- ================= LOCALIDADES ================= -->
                    <TabPanel>
                        <template #header>
                            <i class="pi pi-map-marker tabIcon"></i>
                            <span>Localidades</span>
                            <Tag :value="localidades.length" severity="info" style="margin-left: 8px" />
                        </template>
                        <DataTable
                            :value="localidades"
                            :loading="loading"
                            dataKey="objectId"
                            v-model:filters="filtersLocalidades"
                            :globalFilterFields="['nome']"
                            scrollable
                            scrollHeight="600px"
                            removableSort
                            rowHover
                        >
                            <template #header>
                                <div class="tableHeader">
                                    <FloatLabel>
                                        <InputText id="searchLoc" v-model="filtersLocalidades['global'].value" />
                                        <label for="searchLoc">Pesquisa Global</label>
                                    </FloatLabel>
                                </div>
                            </template>
                            <template #empty>
                                <div class="emptyTable"><strong>Nenhuma localidade cadastrada</strong></div>
                            </template>
                            <template #loading>
                                <div class="loadingBox"><span class="loader"></span></div>
                            </template>

                            <Column field="nome" header="Nome" sortable>
                                <template #body="{ data }">
                                    <span :class="{ inativo: data.ativo === false }">{{ data.nome }}</span>
                                </template>
                            </Column>
                            <Column field="createdAt" header="Cadastrado em" sortable style="width: 150px">
                                <template #body="{ data }">{{ formatDate(data.createdAt) }}</template>
                            </Column>
                            <Column header="Ativo" style="width: 90px">
                                <template #body="{ data }">
                                    <InputSwitch v-model="data.ativo" :pt="ptSwitch(data.ativo)" @change="toggleAtivo('localidade', data)" />
                                </template>
                            </Column>
                            <Column header="Ações" style="width: 120px">
                                <template #body="{ data }">
                                    <div class="actions">
                                        <Button icon="pi pi-pencil" rounded text @click="abrirEdicao('localidade', data)" />
                                        <Button icon="pi pi-trash" rounded text severity="danger" @click="excluir('localidade', data)" />
                                    </div>
                                </template>
                            </Column>
                        </DataTable>
                    </TabPanel>
                </TabView>
            </template>
        </div>

        <!-- Cadastro / edição -->
        <Dialog
            v-model:visible="showDialog"
            modal
            :draggable="false"
            :header="dialogHeader"
            :style="{ width: '460px' }"
            :breakpoints="{ '520px': '96vw' }"
        >
            <div class="form">
                <div class="field">
                    <label>Nome *</label>
                    <InputText v-model="form.nome" :placeholder="cfg.placeholder" autofocus @keyup.enter="salvar" />
                </div>
                <div v-if="dialogTipo === 'objeto'" class="field">
                    <label>Tipo</label>
                    <Dropdown v-model="form.tipo" :options="tiposObjeto" />
                </div>
                <div class="inline">
                    <InputSwitch v-model="form.ativo" inputId="cadAtivo" :pt="ptSwitch(form.ativo)" />
                    <label for="cadAtivo">Ativo (aparece para seleção)</label>
                </div>
                <small v-if="form.objectId && dialogTipo === 'objeto'" class="hint">
                    Ao renomear, o nome também é atualizado nos checklists que usam esta embarcação. Checklists já realizados mantêm o nome antigo.
                </small>
            </div>
            <template #footer>
                <Button label="Cancelar" class="rejectButton" @click="showDialog = false" />
                <Button label="Salvar" icon="pi pi-check" class="acceptButton" :loading="saving" @click="salvar" />
            </template>
        </Dialog>
    </div>
</template>

<style scoped>
.main {
    width: 100dvw;
    height: 100%;
    min-height: 100dvh;
    background-color: var(--primary-color-gc);
    display: flex;
    flex-direction: column;
    align-items: center;
}
.dataCentral {
    width: 90%;
    height: 100%;
    margin-top: 50px;
    padding-bottom: 40px;
}
.buttonsRow {
    width: 100%;
    display: flex;
    justify-content: center;
    margin: 0 0 20px;
    gap: 10px;
}
.noAccess {
    background: var(--white-gc);
    border-radius: 10px;
    padding: 40px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
}
.noAccess .pi {
    font-size: 2rem;
}
.tabIcon {
    margin-right: 8px;
}
.tableHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
}
.emptyTable {
    width: 100%;
    display: flex;
    justify-content: center;
}
.loadingBox {
    width: 100%;
    height: 100%;
    display: flex;
    justify-content: center;
    align-items: center;
}
.actions {
    display: flex;
    gap: 4px;
}
.tags {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
}
.inativo {
    color: #9ca3af;
    text-decoration: line-through;
}
.hint {
    color: gray;
    font-size: 0.85rem;
}
.form {
    display: flex;
    flex-direction: column;
    gap: 14px;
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
.acceptButton {
    background-color: var(--secondary-color-gc);
    color: var(--primary-color-gc);
    border: none;
    font-weight: bold;
}
.rejectButton {
    background-color: var(--white-gc);
    border: 1px solid var(--primary-color-gc);
    color: var(--primary-color-gc);
}
.loader {
    width: 84px;
    height: 84px;
    position: relative;
}
.loader:before,
.loader:after {
    content: '';
    position: absolute;
    right: 0;
    top: 0;
    width: 84px;
    height: 84px;
    border-radius: 50%;
    background: var(--secondary-color-gc);
    animation: push 1s infinite linear alternate;
}
.loader:after {
    background: var(--primary-color-gc);
    animation-direction: alternate-reverse;
}
@keyframes push {
    0% { width: 14px; height: 14px; }
    100% { width: 84px; height: 84px; }
}
</style>
