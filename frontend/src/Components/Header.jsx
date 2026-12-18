import React from 'react'
import { assets } from '../assets/assets';
import { useNavigate } from 'react-router-dom';


const Header = () => {
  const navigate = useNavigate()
  return (
    <div className='flex flex-col md:flex-row bg-blue-500 rounded-lg px-6 md:px-10 h-125 lg:px-20 py-10 md:py-0'>

      {/* left side */}
      <div className='md:w-1/2 flex flex-col items-start justify-center gap-4 py-10 md:py-0'>
        <p className='text-3xl md:text-4xl lg:text-5xl text-white font-bold leading-tight'>
          Book Appointment <br /> With Trusted Doctors
        </p>

        <div className='flex items-center gap-3'>
          <img src={assets.group_profiles} alt="doctors" className='w-20' />
          <p className='text-white text-sm md:text-base flex items-start'>
            Simply browse through our extensive list of trusted doctors, <br />schedule your appointment hassle-free.
          </p>
        </div>

        <button onClick={() => navigate('/doctors')} className='flex items-center gap-2 bg-white px-8 py-3 rounded-full text-gray-700 font-semibold hover:scale-105 transition-all'>
          Book appointment 
          <img src={assets.arrow_icon} alt="arrow" className='w-4' />
        </button>
      </div>

      {/* Right side */}
      <div className='md:w-1/2 flex items-end justify-end'>
        <img className='w-full h-auto md:h-96 object-cover' src={assets.header_img} alt="header" />
      </div>
    </div>

    
  )
}

export default Header