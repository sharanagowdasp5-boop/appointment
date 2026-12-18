import { useNavigate } from "react-router-dom";
import { doctors } from "../assets/assets";
import AutoScrollTrack from "./AutoScrollTrack";

const TopDoctors = () => {
  const navigate = useNavigate();

  return (
    <div className="flex flex-col items-center gap-4 my-16">
      <h1 className="text-3xl font-medium">Top Doctors to Book</h1>
      <p className="sm:w-1/3 text-center text-sm">
        Simply browse through our extensive list of trusted doctors.
      </p>

      <div className="w-full pt-5 px-3 sm:px-0">
        <AutoScrollTrack
          items={doctors.slice(0, 10)}
          ariaLabel="Top doctors"
          speed={36}
          getKey={(item) => item._id}
          renderItem={(item, { isClone }) => (
            <button
              type="button"
              tabIndex={isClone ? -1 : undefined}
              onClick={() => navigate(`/appointment/${item._id}`)}
              className="doctor-marquee-card border border-blue-200 rounded-xl overflow-hidden cursor-pointer bg-white text-left hover:-translate-y-2 transition-all duration-300"
            >
              <img
                className="w-full h-72 object-cover bg-blue-50"
                src={item.image}
                alt={item.name}
                referrerPolicy="no-referrer"
              />
              <div className="p-4">
                <div className="flex items-center gap-2 text-sm text-green-600">
                  <span aria-hidden="true">•</span>
                  <p>Available</p>
                </div>
                <p className="mt-2 text-lg font-semibold">{item.name}</p>
                <p className="text-sm text-gray-600">{item.speciality}</p>
              </div>
            </button>
          )}
        />
      </div>

      <button
        type="button"
        onClick={() => {
          navigate("/doctors");
          window.scrollTo(0, 0);
        }}
        className="px-6 py-2 rounded-md bg-blue-50 text-gray-600"
      >
        more
      </button>
    </div>
  );
};

export default TopDoctors;