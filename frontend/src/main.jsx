import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { LazyMotion, MotionConfig, domAnimation } from 'framer-motion'
import './index.css'
import App from './App.jsx'
import {BrowserRouter } from 'react-router-dom'
import AppcontextProvider from './Context/AppContext.jsx'


createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <AppcontextProvider>
            <App />
          </AppcontextProvider>
        </BrowserRouter>
      </MotionConfig>
    </LazyMotion>
  </StrictMode>
)
