const savedTheme = localStorage.getItem('theme');
const root = document.documentElement;
const savedPalette = localStorage.getItem('palette');
const palettes = ['sage', 'ocean', 'lavender', 'clay'];

if (savedTheme === 'dark') root.setAttribute('data-theme', 'dark');
root.dataset.palette = palettes.includes(savedPalette) ? savedPalette : 'sage';
