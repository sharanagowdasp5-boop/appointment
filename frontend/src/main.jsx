import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { LazyMotion, MotionConfig, domAnimation } from 'framer-motion'
import './index.css'
import './styles/hospital-design.css'
import App from './App.jsx'
import {BrowserRouter } from 'react-router-dom'
import AppContextProvider from './contexts/AppContext.jsx'
import { ThemeProvider } from './contexts/ThemeContext.jsx'


createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <ThemeProvider>
            <AppContextProvider>
              <App />
            </AppContextProvider>
          </ThemeProvider>
        </BrowserRouter>
      </MotionConfig>
    </LazyMotion>
  </StrictMode>
)
