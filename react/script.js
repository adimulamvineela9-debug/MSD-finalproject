// ===== CONFIGURATION =====
const CONFIG = {
    // API Keys (Replace with your actual API keys)
    GEMINI_API_KEY: "YOUR_GEMINI_API_KEY_HERE",
    YOUTUBE_API_KEY: "YOUR_YOUTUBE_API_KEY_HERE",
    NEWS_API_KEY: "YOUR_GNEWS_API_KEY_HERE",
    
    // API URLs
    GEMINI_API_URL: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent',
    YOUTUBE_API_URL: 'https://www.googleapis.com/youtube/v3/search',
    NEWS_API_URL: 'https://gnews.io/api/v4/search',
    
    // Settings
    MAX_VIDEO_RESULTS: 3,
    MAX_NEWS_RESULTS: 9,
    CAROUSEL_INTERVAL: 5000,
    TIP_CHANGE_INTERVAL: 30000,
    
    // Health tips for daily rotation
    DAILY_TIPS: [
      "Stay hydrated by drinking at least 8 glasses of water daily.",
      "Take regular breaks from screen time to rest your eyes.",
      "Practice deep breathing for 5 minutes to reduce stress.",
      "Include colorful fruits and vegetables in every meal.",
      "Walk for at least 30 minutes to boost cardiovascular health.",
      "Maintain good posture to prevent back and neck pain.",
      "Get 7-9 hours of quality sleep for optimal health.",
      "Wash your hands frequently to prevent infections.",
      "Stretch regularly to improve flexibility and circulation.",
      "Practice mindfulness to enhance mental well-being."
    ]
  };
  
  // ===== GLOBAL STATE =====
  const AppState = {
    currentTheme: localStorage.getItem('theme') || 'light',
    currentSection: 'home',
    isMobile: window.innerWidth <= 768,
    sidebarOpen: false,
    currentCarouselSlide: 0,
    carouselInterval: null,
    dailyTipInterval: null,
    healthTipsGenerated: false,
    isLoading: false
  };
  
  // ===== UTILITY FUNCTIONS =====
  const Utils = {
    // Sanitize user input to prevent XSS
    sanitizeInput: (input) => {
      const div = document.createElement('div');
      div.textContent = input;
      return div.innerHTML;
    },
  
    // Show loading overlay
    showLoading: (message = "MediBot is thinking...") => {
      const overlay = document.getElementById('loading-overlay');
      const text = overlay.querySelector('p');
      text.textContent = message;
      overlay.classList.add('active');
      AppState.isLoading = true;
    },
  
    // Hide loading overlay
    hideLoading: () => {
      const overlay = document.getElementById('loading-overlay');
      overlay.classList.remove('active');
      AppState.isLoading = false;
    },
  
    // Show inline loading in container
    showInlineLoading: (containerId, message = "Loading...") => {
      const container = document.getElementById(containerId);
      if (container) {
        container.innerHTML = `
          <div class="loading-inline">
            <i class="fas fa-spinner"></i>
            <span>${message}</span>
          </div>
        `;
      }
    },
  
    // Show error message
    showError: (containerId, message) => {
      const container = document.getElementById(containerId);
      if (container) {
        container.innerHTML = `
          <div class="error-message">
            <p><i class="fas fa-exclamation-triangle"></i> ${message}</p>
          </div>
        `;
      }
    },
  
    // Format response text for better readability
    formatResponse: (text) => {
      return text
        .replace(/##+\s*/g, '')
        .replace(/\*\*/g, '')
        .replace(/\*/g, '')
        .replace(/^\s*>\s*/gm, '')
        .replace(/`([^`]*)`/g, '$1');
    },
  
    // Process Gemini API response into HTML
    processGeminiResponse: (text) => {
      const cleanedText = Utils.formatResponse(text);
      const sections = cleanedText.split('\n\n').filter(section => section.trim());
      
      let html = '<div class="result-content">';
      
      sections.forEach((section, index) => {
        section = section.trim();
        
        // Check for disclaimer
        if (section.toLowerCase().includes('disclaimer') || 
            section.toLowerCase().includes('warning') ||
            section.toLowerCase().includes('consult')) {
          html += `<div class="disclaimer"><p>${section}</p></div>`;
          return;
        }
  
        // Main title
        if (index === 0 && section.length < 100) {
          html += `<h3><i class="fas fa-info-circle"></i> ${section}</h3>`;
        }
        // Subsections
        else if (section.length < 80 && section.match(/^[A-Z][\w\s:]+$/)) {
          html += `<h4>${section}</h4>`;
        }
        // Lists with colons
        else if (section.includes(':') && section.split('\n').length > 1) {
          const lines = section.split('\n').filter(line => line.trim());
          html += '<ul>';
          lines.forEach(line => {
            if (line.includes(':')) {
              const [key, value] = line.split(':').map(s => s.trim());
              html += `<li><strong>${key}:</strong> ${value}</li>`;
            } else {
              html += `<li>${line}</li>`;
            }
          });
          html += '</ul>';
        }
        // Regular paragraphs
        else {
          const lines = section.split('\n').filter(line => line.trim());
          if (lines.length > 1) {
            html += '<ul>';
            lines.forEach(line => html += `<li>${line}</li>`);
            html += '</ul>';
          } else {
            html += `<p>${section}</p>`;
          }
        }
      });
  
      html += '</div>';
      return html;
    },
  
    // Debounce function
    debounce: (func, wait) => {
      let timeout;
      return function executedFunction(...args) {
        const later = () => {
          clearTimeout(timeout);
          func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
      };
    },
  
    // Generate random daily tip
    getRandomTip: () => {
      return CONFIG.DAILY_TIPS[Math.floor(Math.random() * CONFIG.DAILY_TIPS.length)];
    }
  };
  
  // ===== API FUNCTIONS =====
  const API = {
    // Generic API fetch with retry logic
    fetchWithRetry: async (url, options, retries = 2) => {
      for (let attempt = 1; attempt <= retries; attempt++) {
        try {
          const response = await fetch(url, options);
          
          if (!response.ok) {
            let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
            try {
              const errorData = await response.json();
              errorMessage = errorData.error?.message || errorMessage;
            } catch (e) {
              // Use default error message
            }
            throw new Error(errorMessage);
          }
          
          return await response.json();
        } catch (error) {
          console.error(`API attempt ${attempt} failed:`, error.message);
          
          if (attempt === retries) {
            throw new Error(`API request failed: ${error.message}`);
          }
          
          // Wait before retry
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }
    },
  
    // Fetch text response from Gemini API
    fetchGeminiText: async (query, promptPrefix = "") => {
      if (!CONFIG.GEMINI_API_KEY || CONFIG.GEMINI_API_KEY === "YOUR_GEMINI_API_KEY_HERE") {
        throw new Error("Please configure your Gemini API key in the CONFIG object");
      }
  
      const sanitizedQuery = Utils.sanitizeInput(query);
      const prompt = `${promptPrefix} ${sanitizedQuery}. Please provide accurate medical information with appropriate disclaimers.`;
      
      const response = await API.fetchWithRetry(
        `${CONFIG.GEMINI_API_URL}?key=${CONFIG.GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.7,
              maxOutputTokens: 2048
            }
          })
        }
      );
  
      if (!response.candidates || !response.candidates[0]?.content?.parts?.[0]?.text) {
        throw new Error("Invalid response from Gemini API");
      }
  
      return response.candidates[0].content.parts[0].text;
    },
  
    // Fetch YouTube videos
    fetchYouTubeVideos: async (query) => {
      if (!CONFIG.YOUTUBE_API_KEY || CONFIG.YOUTUBE_API_KEY === "YOUR_YOUTUBE_API_KEY_HERE") {
        return []; // Return empty array if no API key configured
      }
  
      const sanitizedQuery = Utils.sanitizeInput(query);
      const searchUrl = `${CONFIG.YOUTUBE_API_URL}?part=snippet&q=${encodeURIComponent(sanitizedQuery)}&type=video&videoEmbeddable=true&maxResults=${CONFIG.MAX_VIDEO_RESULTS}&key=${CONFIG.YOUTUBE_API_KEY}`;
      
      try {
        const response = await API.fetchWithRetry(searchUrl);
        
        if (!response.items || response.items.length === 0) {
          return [];
        }
  
        return response.items.map(item => ({
          title: item.snippet.title,
          videoId: item.id.videoId,
          thumbnail: item.snippet.thumbnails.medium.url
        }));
      } catch (error) {
        console.warn("YouTube API error:", error.message);
        return [];
      }
    },
  
    // Fetch health news
    fetchHealthNews: async () => {
      if (!CONFIG.NEWS_API_KEY || CONFIG.NEWS_API_KEY === "YOUR_GNEWS_API_KEY_HERE") {
        // Return mock news if no API key configured
        return Array.from({length: 6}, (_, i) => ({
          title: `Health News Article ${i + 1}`,
          description: "This is a sample news description. Configure your GNews API key to see real articles.",
          url: "#",
          image: `https://picsum.photos/400/200?random=${i}`,
          source: { name: "Health News" },
          publishedAt: new Date().toISOString()
        }));
      }
  
      const newsUrl = `${CONFIG.NEWS_API_URL}?q=healthcare&lang=en&max=${CONFIG.MAX_NEWS_RESULTS}&token=${CONFIG.NEWS_API_KEY}`;
      
      try {
        const response = await API.fetchWithRetry(newsUrl);
        
        if (!response.articles || response.articles.length === 0) {
          throw new Error("No news articles found");
        }
  
        return response.articles.filter(article => 
          article.image && 
          (article.image.startsWith('http://') || article.image.startsWith('https://'))
        );
      } catch (error) {
        console.warn("News API error:", error.message);
        return [];
      }
    }
  };
  
  // ===== UI COMPONENTS =====
  const UI = {
    // Initialize the application
    init: () => {
      UI.setupEventListeners();
      UI.setupTheme();
      UI.setupMobileHandling();
      UI.startCarousel();
      UI.startDailyTipRotation();
      UI.showSection('home');
    },
  
    // Setup all event listeners
    setupEventListeners: () => {
      // Navigation buttons
      document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const section = btn.dataset.section;
          UI.showSection(section);
        });
      });
  
      // Feature cards navigation
      document.querySelectorAll('.feature-card').forEach(card => {
        card.addEventListener('click', () => {
          const section = card.dataset.section;
          if (section) UI.showSection(section);
        });
      });
  
      // Hero buttons
      document.querySelectorAll('.hero-buttons .btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const section = btn.dataset.section;
          if (section) UI.showSection(section);
        });
      });
  
      // Theme toggle
      document.getElementById('theme-toggle').addEventListener('click', UI.toggleTheme);
  
      // Mobile menu toggle
      document.getElementById('mobile-menu-toggle').addEventListener('click', UI.toggleSidebar);
  
      // Form submissions
      document.getElementById('emergency-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const query = document.getElementById('emergency-input').value.trim();
        if (query) Content.fetchEmergencyContent(query);
      });
  
      document.getElementById('medicine-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const query = document.getElementById('medicine-input').value.trim();
        if (query) Content.fetchMedicineContent(query);
      });
  
      document.getElementById('remedies-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const query = document.getElementById('remedies-input').value.trim();
        if (query) Content.fetchRemediesContent(query);
      });
  
      document.getElementById('diet-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const query = document.getElementById('diet-input').value.trim();
        if (query) Content.fetchDietContent(query);
      });
  
      // Health tips buttons
      document.getElementById('generate-tips').addEventListener('click', Content.generateHealthTips);
      document.getElementById('download-tips').addEventListener('click', Content.downloadHealthTips);
  
      // News filters
      document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          // Filter functionality would go here
        });
      });
  
      // Window resize handling
      window.addEventListener('resize', Utils.debounce(() => {
        AppState.isMobile = window.innerWidth <= 768;
        if (!AppState.isMobile && AppState.sidebarOpen) {
          UI.closeSidebar();
        }
      }, 250));
  
      // Close sidebar when clicking outside on mobile
      document.addEventListener('click', (e) => {
        if (AppState.isMobile && AppState.sidebarOpen) {
          const sidebar = document.getElementById('sidebar');
          const toggle = document.getElementById('mobile-menu-toggle');
          
          if (!sidebar.contains(e.target) && !toggle.contains(e.target)) {
            UI.closeSidebar();
          }
        }
      });
    },
  
    // Setup theme system
    setupTheme: () => {
      document.body.setAttribute('data-theme', AppState.currentTheme);
      const themeIcon = document.querySelector('#theme-toggle i');
      themeIcon.className = AppState.currentTheme === 'light' ? 'fas fa-moon' : 'fas fa-sun';
    },
  
    // Toggle theme
    toggleTheme: () => {
      AppState.currentTheme = AppState.currentTheme === 'light' ? 'dark' : 'light';
      localStorage.setItem('theme', AppState.currentTheme);
      UI.setupTheme();
    },
  
    // Setup mobile handling
    setupMobileHandling: () => {
      AppState.isMobile = window.innerWidth <= 768;
    },
  
    // Toggle sidebar on mobile
    toggleSidebar: () => {
      const sidebar = document.getElementById('sidebar');
      AppState.sidebarOpen = !AppState.sidebarOpen;
      
      if (AppState.sidebarOpen) {
        sidebar.classList.add('open');
      } else {
        sidebar.classList.remove('open');
      }
    },
  
    // Close sidebar
    closeSidebar: () => {
      const sidebar = document.getElementById('sidebar');
      sidebar.classList.remove('open');
      AppState.sidebarOpen = false;
    },
  
    // Show specific section
    showSection: (sectionId) => {
      // Hide all sections
      document.querySelectorAll('.content-section').forEach(section => {
        section.classList.remove('active');
      });
  
      // Show target section
      const targetSection = document.getElementById(sectionId);
      if (targetSection) {
        targetSection.classList.add('active');
        AppState.currentSection = sectionId;
      }
  
      // Update navigation
      document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.remove('active');
      });
  
      const activeBtn = document.querySelector(`[data-section="${sectionId}"]`);
      if (activeBtn) {
        activeBtn.classList.add('active');
      }
  
      // Close sidebar on mobile after navigation
      if (AppState.isMobile && AppState.sidebarOpen) {
        UI.closeSidebar();
      }
  
      // Load section-specific content
      if (sectionId === 'news') {
        Content.loadNews();
      }
  
      // Auto-generate health tips when section is shown
      if (sectionId === 'health-tips' && !AppState.healthTipsGenerated) {
        setTimeout(() => Content.generateHealthTips(), 500);
      }
    },
  
    // Start hero image carousel
    startCarousel: () => {
      const slides = document.querySelectorAll('.carousel-slide');
      if (slides.length <= 1) return;
  
      AppState.carouselInterval = setInterval(() => {
        slides[AppState.currentCarouselSlide].classList.remove('active');
        AppState.currentCarouselSlide = (AppState.currentCarouselSlide + 1) % slides.length;
        slides[AppState.currentCarouselSlide].classList.add('active');
      }, CONFIG.CAROUSEL_INTERVAL);
    },
  
    // Start daily tip rotation
    startDailyTipRotation: () => {
      const tipElement = document.getElementById('daily-tip');
      
      const updateTip = () => {
        tipElement.textContent = Utils.getRandomTip();
      };
  
      // Set initial tip
      updateTip();
  
      // Rotate tips periodically
      AppState.dailyTipInterval = setInterval(updateTip, CONFIG.TIP_CHANGE_INTERVAL);
    },
  
    // Display videos in a container
    displayVideos: (videos, containerId) => {
      const container = document.getElementById(containerId);
      if (!container || videos.length === 0) return;
  
      const videosHtml = videos.map(video => `
        <div class="video-card">
          <div class="video-thumbnail">
            <img src="${video.thumbnail}" alt="${video.title}" loading="lazy">
            <div class="play-overlay">
              <i class="fas fa-play"></i>
            </div>
          </div>
          <div class="video-info">
            <h4>${video.title.substring(0, 60)}...</h4>
            <a href="https://www.youtube.com/watch?v=${video.videoId}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
              <i class="fab fa-youtube"></i> Watch Video
            </a>
          </div>
        </div>
      `).join('');
  
      container.innerHTML = `
        <div class="videos-section">
          <h4><i class="fab fa-youtube"></i> Related Videos</h4>
          <div class="videos-grid">
            ${videosHtml}
          </div>
        </div>
      `;
    }
  };
  
  // ===== CONTENT MANAGEMENT =====
  const Content = {
    // Fetch emergency response content
    fetchEmergencyContent: async (query) => {
      const containerId = 'emergency-results';
      Utils.showInlineLoading(containerId, 'Getting emergency guidance...');
  
      try {
        const [textResponse, videos] = await Promise.all([
          API.fetchGeminiText(
            query, 
            'Provide detailed first aid guidance and emergency response steps for:'
          ),
          API.fetchYouTubeVideos(`first aid emergency ${query} tutorial`)
        ]);
  
        const container = document.getElementById(containerId);
        container.innerHTML = Utils.processGeminiResponse(textResponse);
  
        // Add videos if available
        if (videos.length > 0) {
          UI.displayVideos(videos, containerId);
        }
  
        // Add emergency disclaimer
        container.innerHTML += `
          <div class="disclaimer">
            <p><i class="fas fa-exclamation-triangle"></i> <strong>Emergency Disclaimer:</strong> This information is for educational purposes only. In a real emergency, call your local emergency services immediately (911, 112, etc.). Do not rely solely on AI guidance for life-threatening situations.</p>
          </div>
        `;
  
      } catch (error) {
        console.error('Emergency content error:', error);
        Utils.showError(containerId, `Error loading emergency guidance: ${error.message}`);
      }
    },
  
    // Fetch medicine information
    fetchMedicineContent: async (query) => {
      const containerId = 'medicine-results';
      Utils.showInlineLoading(containerId, 'Analyzing medication...');
  
      try {
        const [textResponse, videos] = await Promise.all([
          API.fetchGeminiText(
            query, 
            'Provide comprehensive information about this medication including uses, dosage, side effects, contraindications, and interactions:'
          ),
          API.fetchYouTubeVideos(`${query} medication information pharmacology`)
        ]);
  
        const container = document.getElementById(containerId);
        container.innerHTML = Utils.processGeminiResponse(textResponse);
  
        // Add videos if available
        if (videos.length > 0) {
          UI.displayVideos(videos, containerId);
        }
  
        // Add medical disclaimer
        container.innerHTML += `
          <div class="disclaimer">
            <p><i class="fas fa-pills"></i> <strong>Medication Disclaimer:</strong> This information is for educational purposes only and should not replace professional medical advice. Always consult your healthcare provider or pharmacist before taking any medication. Never stop or change medication without medical supervision.</p>
          </div>
        `;
  
      } catch (error) {
        console.error('Medicine content error:', error);
        Utils.showError(containerId, `Error loading medication information: ${error.message}`);
      }
    },
  
    // Fetch natural remedies content
    fetchRemediesContent: async (query) => {
      const containerId = 'remedies-results';
      Utils.showInlineLoading(containerId, 'Finding natural remedies...');
  
      try {
        const [textResponse, videos] = await Promise.all([
          API.fetchGeminiText(
            query, 
            'Suggest safe and effective natural remedies, home treatments, and holistic approaches for:'
          ),
          API.fetchYouTubeVideos(`natural remedy home treatment ${query}`)
        ]);
  
        const container = document.getElementById(containerId);
        container.innerHTML = Utils.processGeminiResponse(textResponse);
  
        // Add videos if available
        if (videos.length > 0) {
          UI.displayVideos(videos, containerId);
        }
  
        // Add natural remedies disclaimer
        container.innerHTML += `
          <div class="disclaimer">
            <p><i class="fas fa-leaf"></i> <strong>Natural Remedies Disclaimer:</strong> Natural remedies may interact with medications or have side effects. Some conditions require medical treatment. Consult healthcare providers before using natural remedies, especially if you have existing health conditions or take medications.</p>
          </div>
        `;
  
      } catch (error) {
        console.error('Remedies content error:', error);
        Utils.showError(containerId, `Error loading natural remedies: ${error.message}`);
      }
    },
  
    // Fetch diet and nutrition content
    fetchDietContent: async (query) => {
      const containerId = 'diet-results';
      Utils.showInlineLoading(containerId, 'Creating nutrition plan...');
  
      try {
        const [textResponse, videos] = await Promise.all([
          API.fetchGeminiText(
            query, 
            'Provide detailed nutrition advice, meal planning, and dietary recommendations for:'
          ),
          API.fetchYouTubeVideos(`nutrition diet plan ${query} healthy eating`)
        ]);
  
        const container = document.getElementById(containerId);
        container.innerHTML = Utils.processGeminiResponse(textResponse);
  
        // Add videos if available
        if (videos.length > 0) {
          UI.displayVideos(videos, containerId);
        }
  
        // Add nutrition disclaimer
        container.innerHTML += `
          <div class="disclaimer">
            <p><i class="fas fa-utensils"></i> <strong>Nutrition Disclaimer:</strong> Dietary advice provided is for general information only. Individual nutritional needs vary based on health conditions, allergies, and medications. Consult a registered dietitian or healthcare provider for personalized nutrition planning.</p>
          </div>
        `;
  
      } catch (error) {
        console.error('Diet content error:', error);
        Utils.showError(containerId, `Error loading nutrition information: ${error.message}`);
      }
    },
  
    // Generate personalized health tips
    generateHealthTips: async () => {
      const containerId = 'health-tips-results';
      const generateBtn = document.getElementById('generate-tips');
      const downloadBtn = document.getElementById('download-tips');
  
      if (AppState.isLoading) return;
  
      generateBtn.disabled = true;
      Utils.showInlineLoading(containerId, 'Generating personalized health tips...');
  
      try {
        const categories = ['nutrition', 'exercise', 'sleep', 'stress', 'wellness'];
        const tipPromises = categories.map(category => 
          API.fetchGeminiText(
            `Generate 3 unique, practical ${category} tips`, 
            `Generate exactly 3 actionable health tips for ${category}. Format as a simple numbered list:`
          )
        );
  
        const responses = await Promise.all(tipPromises);
        
        const container = document.getElementById(containerId);
        container.innerHTML = '';
  
        categories.forEach((category, index) => {
          const tips = responses[index].split('\n')
            .filter(line => line.trim() && (line.match(/^\d/) || line.includes('-')))
            .map(tip => tip.replace(/^\d+\.?\s*|-\s*/, '').trim())
            .slice(0, 3);
  
          if (tips.length > 0) {
            const categoryDiv = document.createElement('div');
            categoryDiv.className = `tip-category ${category}`;
            categoryDiv.innerHTML = `
              <div class="tip-category-header">
                <h3>
                  ${Content.getCategoryIcon(category)}
                  ${Content.getCategoryTitle(category)}
                </h3>
              </div>
              <div class="tip-category-content">
                <ul>
                  ${tips.map(tip => `<li>${tip}</li>`).join('')}
                </ul>
              </div>
            `;
            container.appendChild(categoryDiv);
          }
        });
  
        downloadBtn.disabled = false;
        AppState.healthTipsGenerated = true;
  
      } catch (error) {
        console.error('Health tips generation error:', error);
        Utils.showError(containerId, `Error generating health tips: ${error.message}`);
      } finally {
        generateBtn.disabled = false;
      }
    },
  
    // Get category icon
    getCategoryIcon: (category) => {
      const icons = {
        nutrition: '<i class="fas fa-apple-alt"></i>',
        exercise: '<i class="fas fa-dumbbell"></i>',
        sleep: '<i class="fas fa-bed"></i>',
        stress: '<i class="fas fa-spa"></i>',
        wellness: '<i class="fas fa-heart"></i>'
      };
      return icons[category] || '<i class="fas fa-lightbulb"></i>';
    },
  
    // Get category title
    getCategoryTitle: (category) => {
      const titles = {
        nutrition: 'Nutrition Tips',
        exercise: 'Exercise & Fitness',
        sleep: 'Sleep & Rest',
        stress: 'Stress Management',
        wellness: 'General Wellness'
      };
      return titles[category] || 'Health Tips';
    },
  
    // Download health tips as PDF
    downloadHealthTips: () => {
      if (typeof window.jsPDF === 'undefined') {
        alert('PDF generation library not loaded. Please refresh the page and try again.');
        return;
      }
  
      try {
        const container = document.getElementById('health-tips-results');
        const categories = container.querySelectorAll('.tip-category');
  
        if (categories.length === 0) {
          alert('No health tips available to download. Please generate tips first.');
          return;
        }
  
        const { jsPDF } = window.jsPDF;
        const doc = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4'
        });
  
        // Header
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(20);
        doc.text('MediBot Health Tips', 20, 25);
  
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(12);
        doc.text(`Generated on: ${new Date().toLocaleDateString()}`, 20, 35);
  
        let yPosition = 50;
  
        categories.forEach(category => {
          const title = category.querySelector('.tip-category-header h3').textContent;
          const tips = Array.from(category.querySelectorAll('li')).map(li => li.textContent);
  
          // Category title
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(14);
          doc.text(title, 20, yPosition);
          yPosition += 10;
  
          // Tips
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(11);
          
          tips.forEach((tip, index) => {
            const lines = doc.splitTextToSize(`${index + 1}. ${tip}`, 170);
            lines.forEach(line => {
              if (yPosition > 270) {
                doc.addPage();
                yPosition = 20;
              }
              doc.text(line, 25, yPosition);
              yPosition += 6;
            });
            yPosition += 3;
          });
  
          yPosition += 5;
        });
  
        // Footer
        const pageCount = doc.internal.getNumberOfPages();
        for (let i = 1; i <= pageCount; i++) {
          doc.setPage(i);
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(10);
          doc.text(
            'MediBot provides information for educational purposes only. Always consult healthcare professionals.',
            20, 285
          );
          doc.text(`Page ${i} of ${pageCount}`, 180, 285);
        }
  
        doc.save('medibot-health-tips.pdf');
  
      } catch (error) {
        console.error('PDF generation error:', error);
        alert('Error generating PDF. Please try again.');
      }
    },
  
    // Load health news
    loadNews: async () => {
      const containerId = 'news-results';
      Utils.showInlineLoading(containerId, 'Loading latest health news...');
  
      try {
        const articles = await API.fetchHealthNews();
  
        if (articles.length === 0) {
          Utils.showError(containerId, 'No health news articles available at this time.');
          return;
        }
  
        const container = document.getElementById(containerId);
        container.innerHTML = articles.map(article => `
          <article class="news-card">
            <div class="news-image">
              <img src="${article.image}" alt="${article.title}" loading="lazy" 
                   onerror="this.src='https://via.placeholder.com/400x200/e2e8f0/64748b?text=Health+News'">
            </div>
            <div class="news-content">
              <h3 class="news-title">${article.title}</h3>
              <p class="news-description">${article.description || 'Read more to learn about this health topic...'}</p>
              <div class="news-meta">
                <span class="news-source">${article.source.name}</span>
                <span class="news-date">${new Date(article.publishedAt).toLocaleDateString()}</span>
              </div>
              <a href="${article.url}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
                <i class="fas fa-external-link-alt"></i> Read Full Article
              </a>
            </div>
          </article>
        `).join('');
  
      } catch (error) {
        console.error('News loading error:', error);
        Utils.showError(containerId, `Error loading news: ${error.message}`);
      }
    }
  };
  
  // ===== INITIALIZE APPLICATION =====
  document.addEventListener('DOMContentLoaded', () => {
    UI.init();
    
    // Add some additional CSS for video cards and news styling
    const additionalStyles = `
      <style>
        .videos-section {
          margin-top: 2rem;
          padding-top: 2rem;
          border-top: 1px solid var(--border-color);
        }
        
        .videos-section h4 {
          color: var(--primary-color);
          margin-bottom: 1rem;
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }
        
        .videos-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
          gap: 1.5rem;
        }
        
        .video-card {
          background: var(--bg-secondary);
          border-radius: var(--border-radius);
          overflow: hidden;
          transition: transform var(--transition-fast);
        }
        
        .video-card:hover {
          transform: translateY(-2px);
        }
        
        .video-thumbnail {
          position: relative;
          height: 180px;
          overflow: hidden;
        }
        
        .video-thumbnail img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        
        .play-overlay {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          width: 60px;
          height: 60px;
          background: rgba(0, 0, 0, 0.7);
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          color: white;
          font-size: 1.5rem;
        }
        
        .video-info {
          padding: 1rem;
        }
        
        .video-info h4 {
          font-size: 0.95rem;
          margin-bottom: 0.75rem;
          color: var(--text-primary);
          line-height: 1.3;
        }
        
        @media (max-width: 768px) {
          .videos-grid {
            grid-template-columns: 1fr;
          }
        }
      </style>
    `;
    
    document.head.insertAdjacentHTML('beforeend', additionalStyles);
  });
  
  // ===== ERROR HANDLING =====
  window.addEventListener('error', (event) => {
    console.error('Global error:', event.error);
  });
  
  window.addEventListener('unhandledrejection', (event) => {
    console.error('Unhandled promise rejection:', event.reason);
  });
  
  // ===== EXPORT FOR EXTERNAL ACCESS =====
  window.MediBot = {
    API,
    UI,
    Content,
    Utils,
    AppState,
    CONFIG
  };