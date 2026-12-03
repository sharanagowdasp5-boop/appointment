import React from 'react'
import { useNavigate } from 'react-router-dom'
import { doctors } from '../assets/assets'

const TopDoctors = () => {

  const navigate = useNavigate()
  

  return (
    <div className='flex flex-col items-center gap-4 my-16'>
      <h1 className='text-3xl font-medium'>Top Doctors to Book</h1>
      <p className='sm:w-1/3 text-center text-sm'>Simply browse through our extensive list of trusted doctors.</p>

      <div className='w-full grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-5 pt-5 px-3 sm:px-0'>
        {doctors.slice(0, 10).map((item) => (
          <div onClick={() => navigate(`/appointment/${item._id}`)} className='border border-blue-200 rounded-xl overflow-hidden cursor-pointer hover:-translate-y-2 transition-all duration-500' key={item._id}>
            <img className='w-full h-72 object-cover bg-blue-50' src={item.image} alt={item.name} />
            <div className='p-4'>
              <div className='flex items-center gap-2 text-sm text-green-500'>
                <span className='w-2 h-2 bg-green-500 rounded-full'></span>
                <p>Available</p>
              </div>
              <p className='mt-4 text-lg font-semibold'>{item.name}</p>
              <p className='text-sm text-gray-600'>{item.speciality}</p>
            </div>
          </div>
        ))}
      </div>
      <button onClick={()=>{navigate('/doctors'); scrollTo(0,0)}} className='px-6 py-2 rounded-md bg-blue-50 text-gray-600'>more</button>
    </div>
  )
}

export default TopDoctors