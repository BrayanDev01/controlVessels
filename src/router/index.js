import { createRouter, createWebHistory } from "vue-router";
import Home from '../views/Home.vue';
import Form from '../views/Form.vue';
import Login from '../views/Login.vue';
import NotFound from '../views/NotFound.vue';
import VesselView from '../views/VesselView.vue';
import Instruments from '../views/Instruments.vue';
import Anomalies from '../views/Anomalies.vue'
import HistoricForm from '../views/HistoricForm.vue'
import ControlChanges from '../views/ControlChanges.vue'
import RNC from '../views/Rnc.vue'
import { userInfoStore } from "../store/UserInfos";
import Purgatory from "../views/Purgatory.vue";
import addRNC from "../components/RncComponents/addRNC.vue";


const routes = [
    {
        path:'/',
        name:'login',
        component: Login
    },
    {
        path:'/home',
        name:'home',
        component: Home
    },
    {
        path:'/form',
        name:'form',
        component: Form
    },
    {
        path:'/instruments',
        name:'instruments',
        component: Instruments
    },
    {
        path:'/vesselView/:id',
        name:'vesselview',
        component: VesselView
    },
    { 
        path: '/:pathMatch(.*)*', 
        name: 'NotFound', 
        component: NotFound 
    },
    {
        path: '/anomalies',
        name: 'anomalies',
        component: Anomalies
    },
    {
        path: '/historic/:id',
        name: 'historic',
        component: HistoricForm
    },
    {
        path: '/controlchanges',
        name: 'ControlChanges',
        component: ControlChanges
    },
    {
        path: '/noncompliance',
        name: 'RNC',
        component: RNC
    },
    {
        path: '/addrnc',
        name: 'AddRNC',
        component: addRNC
    },
    {
        path: '/purgatory',
        name: 'Purgatorio',
        component: Purgatory
    },
    {
        path: '/checklists',
        name: 'checklists',
        component: () => import('../views/Checklists.vue'),
    },
    {
        path: '/checklists/assinar/:id',
        name: 'checklistAssinatura',
        component: () => import('../views/ChecklistAssinatura.vue'),
        meta: { public: true }, // não exige login: a senha é pedida na hora de assinar
    },
    {
        path: '/checklists/cadastros',
        name: 'checklistCadastros',
        component: () => import('../views/ChecklistCadastros.vue'),
    },
]

const router = createRouter({
    history: createWebHistory(),
    routes,
})

router.beforeEach((to, from, next) => {
    if (to.meta?.public) return next();
    const store = userInfoStore();
    if (to.name !== 'login' && store.returnInfos === null && localStorage.getItem('loggedUser') === null){
      next({ name:'login' })
    }
    else {
      next()
    }
})

export default router