import { mount } from 'svelte';
import './app.css';
import App from './ui/App.svelte';
import { initApp } from './ui/store.svelte';
import { registerSW } from 'virtual:pwa-register';

registerSW({ immediate: true });
document.getElementById('boot')?.remove();
mount(App, { target: document.getElementById('app')! });
void initApp();
