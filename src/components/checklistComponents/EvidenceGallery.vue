<script>
export default {
    props: {
        files: { type: Array, default: () => [] },
        removable: { type: Boolean, default: false },
    },
    emits: ['remove'],
    methods: {
        isImage(f) {
            return (f.type || '').startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(f.url || '');
        },
        open(f) {
            window.open(f.url, '_blank');
        },
    },
};
</script>

<template>
    <div class="gallery" v-if="files && files.length">
        <div v-for="(f, i) in files" :key="f.url" class="thumb" :title="f.name">
            <img v-if="isImage(f)" :src="f.url" :alt="f.name" @click="open(f)" />
            <div v-else class="fileBox" @click="open(f)">
                <i class="pi pi-file" style="font-size: 1.6rem"></i>
                <span>{{ f.name }}</span>
            </div>
            <button v-if="removable" class="removeBtn" type="button" @click.stop="$emit('remove', i)">
                <i class="pi pi-times"></i>
            </button>
        </div>
    </div>
    <small v-else class="noFiles">Nenhum arquivo anexado</small>
</template>

<style scoped>
.gallery {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 8px;
}
.thumb {
    position: relative;
    width: 96px;
    height: 96px;
    border-radius: 8px;
    overflow: hidden;
    border: 1px solid rgb(220, 220, 220);
    cursor: pointer;
    background: #fafafa;
}
.thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}
.fileBox {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 4px;
    text-align: center;
}
.fileBox span {
    font-size: 0.65rem;
    word-break: break-all;
    max-height: 2.4em;
    overflow: hidden;
}
.removeBtn {
    position: absolute;
    top: 3px;
    right: 3px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: none;
    background: rgba(0, 0, 0, 0.6);
    color: white;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.7rem;
}
.noFiles {
    color: gray;
}
</style>
