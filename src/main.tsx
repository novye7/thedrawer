import React from 'react';
import { createRoot } from 'react-dom/client';
import { DrawingStudio } from './DrawingStudio';
import {ThemeProvider} from './Theme';

createRoot(document.getElementById('root')!).render(<React.StrictMode><ThemeProvider><DrawingStudio/></ThemeProvider></React.StrictMode>);
