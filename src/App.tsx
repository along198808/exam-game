import { Routes, Route, Link } from "react-router-dom";
import HomePage from "./pages/HomePage";
import AnswerPage from "./pages/AnswerPage";
import WrongQuestionPage from "./pages/WrongQuestionPage";
import SectPage from "./pages/SectPage";
import AchievementPage from "./pages/AchievementPage";
import DisciplePage from "./pages/DisciplePage";
import ExamPage from "./pages/ExamPage";
import WorldMapPage from "./pages/WorldMapPage";
import CollectionPage from "./pages/CollectionPage";
import "./App.css";
import TideBanner from "./components/TideBanner";
import OnboardingGuide from "./components/OnboardingGuide";
import ErrorBoundary from "./components/ErrorBoundary";

function App() {
  return (
    <ErrorBoundary>
    <div className="app">
      <OnboardingGuide />
      <TideBanner />
      <header className="app-header">
        <Link to="/" className="app-logo">
          🏯 金融民工修仙传
        </Link>
        <nav className="app-nav">
          <Link to="/">首页</Link>
          <Link to="/sect">宗门</Link>
          <Link to="/world">世界</Link>
          <Link to="/disciple">弟子</Link>
          <Link to="/achievement">成就</Link>
          <Link to="/collection">图鉴</Link>
          <Link to="/exam">问道</Link>
        </nav>
      </header>
      <main className="app-main">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/answer/:subjectId" element={<AnswerPage />} />
          <Route path="/wrong" element={<WrongQuestionPage />} />
          <Route path="/sect" element={<SectPage />} />
          <Route path="/sectmap" element={<SectPage />} />
          <Route path="/world" element={<WorldMapPage />} />
          <Route path="/achievement" element={<AchievementPage />} />
          <Route path="/disciple" element={<DisciplePage />} />
          <Route path="/collection" element={<CollectionPage />} />
          <Route path="/exam" element={<ExamPage />} />
        </Routes>
      </main>
    </div>
    </ErrorBoundary>
  );
}

export default App;
