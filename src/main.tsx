import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { DrawingStudio } from './DrawingStudio';
import {ThemeProvider} from './Theme';

createRoot(document.getElementById('root')!).render(<React.StrictMode><ThemeProvider>{location.pathname.replace(/\/$/, '') === '/board' ? <App/> : <DrawingStudio/>}</ThemeProvider></React.StrictMode>);
