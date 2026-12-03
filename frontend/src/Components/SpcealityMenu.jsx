import React from 'react'
import { specialityData } from '../assets/assets'
import { useNavigate } from 'react-router-dom'

const SpcealityMenu = () => {
  const navigate = useNavigate()

  return (
    <div id='speciality' className='flex flex-col items-center gap-4 py-16 text-gray-800'>
      <h1 className='text-3xl font-bold'>Find by Speciality</h1>
      <p className='sm:w-1/2 text-center text-sm text-white'>Simply browse through our extensive list of trusted doctors, schedule your appointment hassle-free.</p>
      
      <div className='w-full px-4 sm:px-0'>
        <div className='flex sm:justify-center grid-row-auto gap-4 pt-5 w-full overflow-scroll'>
          {specialityData.map((item, index) => (
            <div 
              key={index}
              onClick={() => navigate(`/doctors/${item.speciality}`)}

              className='flex flex-col text-white items-center text-xs cursor-pointer `flex-shrink-0 hover:translate-y-[-10px]` transition-all duration-300'
            >
              <img className='w-16 sm:w-24 mb-2 rounded-full bg-blue-50' src={item.image} alt={item.speciality} />
              <p className='text-sm font-medium'>{item.speciality}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default SpcealityMenu