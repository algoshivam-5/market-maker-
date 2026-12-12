import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { TerminalLayout } from "./components/layout/TerminalLayout";
import { AppProvider } from "./context/AppContext";
import { AIAssistant } from "./pages/AIAssistant";
import { CompareStocks } from "./pages/CompareStocks";
import { Dashboard } from "./pages/Dashboard";
import { NewsIntelligence } from "./pages/NewsIntelligence";
import { Portfolio } from "./pages/Portfolio";
import { Settings } from "./pages/Settings";
import { StockResearch } from "./pages/StockResearch";

export function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <TerminalLayout>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/research" element={<StockResearch />} />
            <Route path="/research/:symbol" element={<StockResearch />} />
            <Route path="/compare" element={<CompareStocks />} />
            <Route path="/news" element={<NewsIntelligence />} />
            <Route path="/assistant" element={<AIAssistant />} />
            <Route path="/portfolio" element={<Portfolio />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </TerminalLayout>
      </BrowserRouter>
    </AppProvider>
  );
}

export default App;
