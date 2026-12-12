import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './App.css';

function App() {
  return (<>
    <div>
	    <h1>Hello World!</h1>
	  </div>
  </>);
}

createRoot(document.getElementById('root'))
  .render(<StrictMode>
    <App />
  </StrictMode>);
