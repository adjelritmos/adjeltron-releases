// Peças que são câmaras: centro da objetiva no referencial da peça (objetiva para +y; o "cima" da
// imagem é −x e a direita é +z).
export const CAMERA_LENS = { cameraModule: [0.35, 0.72, 0], ov7670: [0.45, 1.5, 0], esp32cam: [-0.95, 1.18, 0], esp32camMB: [-0.95, 2.19, 0] }
export const isCamera = (p) => !!CAMERA_LENS[p?.type]
