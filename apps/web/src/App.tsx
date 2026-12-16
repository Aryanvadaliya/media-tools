import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { CombineAndJpgToPdfPage } from './pages/CombineAndJpgToPdfPage';
import { MergePdfPage } from './pages/MergePdfPage';
import { SplitPdfPage } from './pages/SplitPdfPage';
import { PdfToImagesPage } from './pages/PdfToImagesPage';
import { UnlockPdfPage } from './pages/UnlockPdfPage';
import { CompressPdfPage } from './pages/CompressPdfPage';
import { CompressImagePage } from './pages/CompressImagePage';
import { OfficeConvertersPage } from './pages/OfficeConvertersPage';
import { MediaDownloaderPage } from './pages/MediaDownloaderPage';
import { OrganizePdfPage } from './pages/OrganizePdfPage';
import { ImageConverterPage } from './pages/ImageConverterPage';

export function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route
            path="/combine-pdf"
            element={<CombineAndJpgToPdfPage mode="combine" />}
          />
          <Route
            path="/jpg-to-pdf"
            element={<CombineAndJpgToPdfPage mode="jpg-to-pdf" />}
          />
          <Route path="/merge-pdf" element={<MergePdfPage />} />
          <Route path="/split-pdf" element={<SplitPdfPage />} />
          <Route path="/organize-pdf" element={<OrganizePdfPage />} />
          <Route
            path="/pdf-to-jpg"
            element={<PdfToImagesPage format="jpeg" />}
          />
          <Route path="/pdf-to-png" element={<PdfToImagesPage format="png" />} />
          <Route path="/unlock-pdf" element={<UnlockPdfPage />} />
          <Route path="/compress-pdf" element={<CompressPdfPage />} />
          <Route path="/compress-image" element={<CompressImagePage />} />
          <Route path="/image-converter" element={<ImageConverterPage />} />
          <Route
            path="/excel-to-pdf"
            element={<OfficeConvertersPage mode="excel-to-pdf" />}
          />
          <Route
            path="/word-to-pdf"
            element={<OfficeConvertersPage mode="word-to-pdf" />}
          />
          <Route
            path="/pdf-to-excel"
            element={<OfficeConvertersPage mode="pdf-to-excel" />}
          />
          <Route
            path="/pdf-to-word"
            element={<OfficeConvertersPage mode="pdf-to-word" />}
          />
          <Route path="/media-downloader" element={<MediaDownloaderPage />} />
          <Route path="*" element={<HomePage />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}

export default App;
