import './src/polyfill';
import { installCrashReporting } from './src/crash';
import { registerRootComponent } from 'expo';
import App from './App';

installCrashReporting();
registerRootComponent(App);
