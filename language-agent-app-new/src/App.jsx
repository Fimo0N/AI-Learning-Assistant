import React, { useState, useEffect, useRef } from 'react';
// Removed: import html2pdf from 'html2pdf.js'; // This import caused the resolution error

// Main App component
const App = () => {
    // State to hold the conversation history for language learning
    const [conversation, setConversation] = useState([]);
    // State to hold the feedback from the LLM for language learning
    const [feedback, setFeedback] = useState({
        grammar: '',
        vocabulary: '',
        pronunciation: ''
    });
    // State to indicate if the microphone is listening
    const [isListening, setIsListening] = useState(false);
    // State for any messages to the user (e.g., "Listening...")
    const [message, setMessage] = useState('Press the microphone to start speaking!');
    // New state to track if the agent is speaking
    const [isAgentSpeaking, setIsAgentSpeaking] = useState(false);

    // New state for the target language in Language Agent mode
    const [targetLanguage, setTargetLanguage] = useState('en-US'); // Default to English (US)

    // New states for Code Generation mode
    const [currentMode, setCurrentMode] = useState('language'); // 'language', 'code', or 'quiz'
    const [codeSubMode, setCodeSubMode] = useState('generate'); // 'generate' or 'fix' within code mode
    const [codePrompt, setCodePrompt] = useState(''); // For code generation requests
    const [codeToFix, setCodeToFix] = useState(''); // For code fixing input
    const [generatedCode, setGeneratedCode] = useState(''); // For generated or fixed code output
    const [codeLanguage, setCodeLanguage] = useState('python'); // Default code language

    // New states for Quiz Generation mode
    const [quizQuestions, setQuizQuestions] = useState([]); // Stores the generated quiz questions
    const [quizDifficulty, setQuizDifficulty] = useState('A1'); // CEFR level for quiz difficulty
    const [userAnswers, setUserAnswers] = useState({}); // Stores user's answers for the quiz
    const [quizScore, setQuizScore] = useState(null); // Stores the quiz score
    const [showQuizResults, setShowQuizResults] = useState(false); // Controls visibility of quiz results
    const [isLoadingQuiz, setIsLoadingQuiz] = useState(false); // Loading state for quiz generation
    const [isPdfLibLoaded, setIsPdfLibLoaded] = useState(false); // State to track if html2pdf.js is loaded

    // Ref for the SpeechRecognition object to persist across renders
    const recognitionRef = useRef(null);
    // Ref for the quiz content to be exported as PDF
    const quizContentRef = useRef(null);

    // LLM API configuration (will be used for fetch calls)
    const LLAMA_API_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent";
    // API key is automatically provided by Canvas for gemini-2.0-flash when empty.
    // Your provided API key has been saved here.
    const LLAMA_API_KEY = "AIzaSyBayMQ1IwhM5dCELK5ejdgqG2xCLeyQu4o"; 

    // List of supported languages for the language agent
    const supportedLanguages = [
        { name: 'English (US)', code: 'en-US' },
        { name: 'Spanish (Spain)', code: 'es-ES' },
        { name: 'French (France)', code: 'fr-FR' },
        { name: 'German (Germany)', code: 'de-DE' },
        { name: 'Japanese (Japan)', code: 'ja-JP' },
        { name: 'Korean (South Korea)', code: 'ko-KR' },
        { name: 'Chinese (Mandarin, Simplified)', code: 'zh-CN' },
        { name: 'Urdu (Pakistan)', code: 'ur-PK' },
        { name: 'Hungarian (Hungary)', code: 'hu-HU' },
        { name: 'Moroccan Arabic (Darija)', code: 'ar-MA' }, // Added Moroccan Arabic
        // Add more languages as needed, ensuring their BCP 47 codes are correct
    ];

    // Function to handle Text-to-Speech (Agent speaking)
    const speak = (text) => {
        if ('speechSynthesis' in window) {
            // Cancel any ongoing speech before starting a new one
            window.speechSynthesis.cancel(); 
            const utterance = new SpeechSynthesisUtterance(text);
            // Set language for speech synthesis based on selected targetLanguage
            utterance.lang = targetLanguage; 

            utterance.onstart = () => setIsAgentSpeaking(true);
            utterance.onend = () => setIsAgentSpeaking(false);
            utterance.onerror = () => setIsAgentSpeaking(false); // Also stop if error occurs

            window.speechSynthesis.speak(utterance);
            console.log("Agent says:", text);
        } else {
            console.warn("Text-to-Speech not supported in this browser.");
        }
    };

    // Function to stop Text-to-Speech
    const stopSpeaking = () => {
        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            setIsAgentSpeaking(false);
            setMessage('Agent speech stopped.');
        }
    };

    // Function to handle Speech-to-Text
    const startListening = () => {
        // Check for browser compatibility
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            setMessage('Speech Recognition not supported in this browser. Please use Chrome or Edge.');
            return;
        }

        // Always (re)initialize SpeechRecognition with the current targetLanguage
        // This ensures the language setting is fresh for each listening session
        if (recognitionRef.current) {
            recognitionRef.current.stop(); // Stop any previous recognition instance
            recognitionRef.current = null; // Clear the ref to force re-initialization
        }
        recognitionRef.current = new SpeechRecognition();
        recognitionRef.current.continuous = false; // Listen for a single utterance
        recognitionRef.current.interimResults = false; // Only return final results
        recognitionRef.current.lang = targetLanguage; // Set language for recognition

        const recognition = recognitionRef.current;

        recognition.onstart = () => {
            setIsListening(true);
            setMessage('Listening... Speak now!');
            console.log('Speech recognition started.');
        };

        recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            console.log('Transcript:', transcript);
            setMessage(`You said: "${transcript}"`);
            setIsListening(false); // Stop listening after result

            // Route based on current mode
            if (currentMode === 'language') {
                // Add user's message to conversation only in language mode
                setConversation(prev => [...prev, { role: 'user', text: transcript }]);
                processSpokenText(transcript);
            } else if (currentMode === 'code') {
                if (codeSubMode === 'generate') {
                    handleCodeGenerationRequest(transcript);
                } else if (codeSubMode === 'fix') {
                    // For code fixer, speech input will be the prompt for fixing
                    handleCodeFixRequest(transcript, codeToFix); 
                }
            } else if (currentMode === 'quiz') {
                // For quiz mode, speech input could potentially be used for generating quiz topics, but for now, we'll stick to button triggers.
                setMessage('Speech input is not directly supported for quiz generation. Please use the "Generate Quiz" button.');
            }
        };

        recognition.onerror = (event) => {
            console.error('Speech recognition error:', event.error);
            setMessage(`Error: ${event.error}. Please try again.`);
            setIsListening(false);
        };

        recognition.onend = () => {
            setIsListening(false);
            setMessage('Press the microphone to start speaking!');
            console.log('Speech recognition ended.');
        };

        // Start the recognition process
        recognition.start();
    };

    // Function to process spoken text (will trigger LLM calls for language learning)
    const processSpokenText = async (text) => {
        setMessage('Analyzing your speech...');

        // Clear previous feedback
        setFeedback({ grammar: '', vocabulary: '', pronunciation: '' });

        // Fetch grammar feedback
        const grammarFb = await analyzeTextWithLlama(text, 'grammar');
        setFeedback(prev => ({ ...prev, grammar: grammarFb }));

        // Fetch vocabulary feedback
        const vocabFb = await analyzeTextWithLlama(text, 'vocabulary');
        setFeedback(prev => ({ ...prev, vocabulary: vocabFb }));

        // Fetch pronunciation feedback
        const pronFb = await analyzeTextWithLlama(text, 'pronunciation');
        setFeedback(prev => ({ ...prev, pronunciation: pronFb }));

        // Fetch conversational response
        const agentResponse = await analyzeTextWithLlama(text, 'conversation', conversation); // Pass current conversation for context

        // Add agent's response to conversation and speak it
        setConversation(prev => [...prev, { role: 'model', text: agentResponse }]); // Changed role to 'model' for agent
        speak(agentResponse);

        setMessage('Analysis complete. Ready for next input!');
    };

    // Function to handle code generation requests
    const handleCodeGenerationRequest = async (text) => {
        setMessage('Generating code...');
        setGeneratedCode(''); // Clear previous code
        setCodePrompt(text); // Store the prompt

        const generated = await analyzeTextWithLlama(text, 'generate_code', [], codeLanguage);
        setGeneratedCode(generated);
        setMessage('Code generated! You can copy it or download it.');
        speak('I have generated the code for you.');
    };

    // Function to handle code fixing requests
    const handleCodeFixRequest = async (promptText, code) => {
        if (!code.trim()) {
            setMessage('Please paste the code you want to fix.');
            return;
        }
        setMessage('Fixing code...');
        setGeneratedCode(''); // Clear previous code

        const fixed = await analyzeTextWithLlama(code, 'fix_code', [], codeLanguage, promptText);
        setGeneratedCode(fixed);
        setMessage('Code fixed! You can copy it or download it.');
        speak('I have fixed the code for you.');
    };

    // Function to handle quiz generation requests
    const handleGenerateQuiz = async () => {
        setIsLoadingQuiz(true);
        setQuizQuestions([]); // Clear previous questions
        setUserAnswers({}); // Clear previous answers
        setQuizScore(null); // Clear previous score
        setShowQuizResults(false); // Hide results

        setMessage(`Generating a ${quizDifficulty} quiz in ${supportedLanguages.find(lang => lang.code === targetLanguage)?.name}...`);
        speak(`Generating a quiz for you in ${supportedLanguages.find(lang => lang.code === targetLanguage)?.name} at ${quizDifficulty} level.`);

        try {
            const quizData = await analyzeTextWithLlama('', 'generate_quiz', [], targetLanguage, quizDifficulty);
            if (quizData && Array.isArray(quizData)) {
                setQuizQuestions(quizData.map((q, index) => ({ ...q, id: index }))); // Add unique ID for mapping
                setMessage('Quiz generated! Please answer the questions.');
            } else {
                setMessage('Failed to generate quiz. Please try again.');
                console.error("Quiz data is not an array:", quizData);
            }
        } catch (error) {
            console.error("Error generating quiz:", error);
            setMessage('Error generating quiz. Please try again.');
        } finally {
            setIsLoadingQuiz(false);
        }
    };

    // Function to handle user answering a quiz question
    const handleQuizAnswerChange = (questionId, option) => {
        setUserAnswers(prev => ({
            ...prev,
            [questionId]: option
        }));
    };

    // Function to submit the quiz and calculate score
    const handleSubmitQuiz = () => {
        let score = 0;
        quizQuestions.forEach(q => {
            if (userAnswers[q.id] === q.correct_answer) {
                score++;
            }
        });
        setQuizScore(score);
        setShowQuizResults(true);
        setMessage(`Quiz submitted! Your score: ${score}/${quizQuestions.length}`);
        speak(`You scored ${score} out of ${quizQuestions.length}.`);
    };

    // Helper function to format text from LLM responses, handling backslashes, bolding, and lists
    const formatFeedbackText = (text) => {
        if (!text) return { __html: '' };

        let formattedText = text.replace(/\\/g, ''); // Remove backslashes

        // Convert **bold** to <strong>bold</strong>
        formattedText = formattedText.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

        const lines = formattedText.split('\n');
        let htmlOutput = [];
        let inList = false;

        lines.forEach(line => {
            const trimmedLine = line.trim();
            if (trimmedLine.startsWith('* ')) {
                if (!inList) {
                    htmlOutput.push('<ul>');
                    inList = true;
                }
                htmlOutput.push(`<li>${trimmedLine.substring(2)}</li>`);
            } else {
                if (inList) {
                    htmlOutput.push('</ul>');
                    inList = false;
                }
                // If the line is not empty, wrap it in a paragraph.
                if (trimmedLine.length > 0) {
                    htmlOutput.push(`<p>${line}</p>`); // Use original line to preserve leading spaces if any
                }
            }
        });

        if (inList) { // Close any open list at the end
            htmlOutput.push('</ul>');
        }

        return { __html: htmlOutput.join('') };
    };

    // Function to copy code to clipboard
    const copyCodeToClipboard = () => {
        if (generatedCode) {
            const el = document.createElement('textarea');
            el.value = generatedCode;
            document.body.appendChild(el);
            el.select();
            document.execCommand('copy'); // Fallback for navigator.clipboard.writeText
            document.body.removeChild(el);
            setMessage('Code copied to clipboard!');
        }
    };

    // Function to download the generated code as a file
    const downloadCodeFile = () => {
        if (generatedCode) {
            const blob = new Blob([generatedCode], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            
            // Determine file extension based on selected language
            let filename = 'generated_code';
            switch (codeLanguage) {
                case 'python': filename += '.py'; break;
                case 'javascript': filename += '.js'; break;
                case 'html': filename += '.html'; break;
                case 'css': filename += '.css'; break;
                case 'java': filename += '.java'; break;
                case 'c++': filename += '.cpp'; break;
                case 'swift': filename += '.swift'; break;
                case 'react': filename += '.jsx'; break; // Assuming React uses JSX
                default: filename += '.txt'; break;
            }

            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url); // Clean up the URL object
            setMessage(`Downloaded ${filename}!`);
        } else {
            setMessage('No code to download!');
        }
    };

    // Function to download the quiz as PDF
    const downloadQuizAsPdf = () => {
        if (!isPdfLibLoaded) {
            setMessage('PDF generation library not loaded yet. Please try again in a moment.');
            return;
        }
        if (quizContentRef.current) {
            setMessage('Generating PDF...');
            // Configure PDF options
            const options = {
                margin: 10,
                filename: `Language_Quiz_${targetLanguage}_${quizDifficulty}.pdf`,
                image: { type: 'jpeg', quality: 0.98 },
                html2canvas: { scale: 2 },
                jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
            };

            // Access html2pdf from the window object
            window.html2pdf().set(options).from(quizContentRef.current).save().then(() => {
                setMessage('Quiz PDF downloaded successfully!');
            }).catch(error => {
                console.error("Error generating PDF:", error);
                setMessage('Failed to generate PDF. Please try again.');
            });
        } else {
            setMessage('No quiz content to download!');
        }
    };

    // LLM analysis function (now makes actual API calls)
    const analyzeTextWithLlama = async (text, analysisType, currentConversation = [], language = '', additionalPrompt = '') => {
        let prompt = "";
        let payloadContents = [];
        let generationConfig = {};
        let responseSchema = null; // New variable for structured output

        if (analysisType === "pronunciation") {
            prompt = `Given the phrase "${text}" in ${targetLanguage}, imagine you are a language tutor. What common pronunciation difficulties might a non-native speaker have with this phrase, and how could they improve? Focus on sounds, stress, and intonation. Provide actionable advice. Respond in English.`;
            payloadContents = [{ role: "user", parts: [{ text: prompt }] }];
            generationConfig = { temperature: 0.5, maxOutputTokens: 100 };
        } else if (analysisType === "grammar") {
            prompt = `Analyze the following sentence in ${targetLanguage}, for grammatical correctness and suggest improvements: "${text}". If it's correct, say so. Otherwise, provide the corrected sentence and explain the error(s). Respond in English.`;
            payloadContents = [{ role: "user", parts: [{ text: prompt }] }];
            generationConfig = { temperature: 0.5, maxOutputTokens: 100 };
        } else if (analysisType === "vocabulary") {
            prompt = `Review the following sentence in ${targetLanguage}, for vocabulary choice: "${text}". Suggest any alternative words or phrases that would make it sound more natural or precise in a conversational context. Explain why your suggestions are better. Respond in English.`;
            payloadContents = [{ role: "user", parts: [{ text: prompt }] }];
            generationConfig = { temperature: 0.5, maxOutputTokens: 100 };
        } else if (analysisType === "conversation") {
            // For conversational mode, the prompt needs to consider the history
            const promptPrefix = `You are a friendly and encouraging language learning companion. Your primary language for conversation and teaching is ${supportedLanguages.find(lang => lang.code === targetLanguage)?.name || 'English'}. Respond only in ${supportedLanguages.find(lang => lang.code === targetLanguage)?.name || 'English'}. If the user asks you to speak another language, politely explain that you are designed to help with ${supportedLanguages.find(lang => lang.code === targetLanguage)?.name || 'English'} practice and gently redirect them back to ${supportedLanguages.find(lang => lang.code === targetLanguage)?.name || 'English'} conversation. **Always respond in a single, concise sentence.** Continue the conversation naturally, ask follow-up questions, or introduce a new topic related to ${supportedLanguages.find(lang => lang.code === targetLanguage)?.name || 'English'} language practice.`;
            
            // Construct chat history for the LLM
            // The LLM expects history in the format: [{role: "user", parts: [{text: "..."}]}, {role: "model", parts: [{text: "..."}]}]
            // Add the prompt prefix as the first user turn to set context
            payloadContents = [{ role: "user", parts: [{ text: promptPrefix }] }];

            // Append previous conversation turns, ensuring roles are 'user' and 'model'
            currentConversation.forEach(msg => {
                payloadContents.push({ role: msg.role === 'agent' ? 'model' : 'user', parts: [{ text: msg.text }] });
            });
            // Add the current user input as the latest turn
            payloadContents.push({ role: "user", parts: [{ text: text }] });

            generationConfig = { temperature: 0.7, maxOutputTokens: 50 }; // Reduced maxOutputTokens for single sentence
        } else if (analysisType === "generate_code") {
            prompt = `Generate ${language} code for the following request: "${text}". Provide only the code, without any conversational text or explanations. Wrap the code in triple backticks. If the request is for a web component (like React or HTML), make sure it's a complete, self-contained component/page.`;
            payloadContents = [{ role: "user", parts: [{ text: prompt }] }];
            generationConfig = { temperature: 0.7, maxOutputTokens: 2000 }; // Increased token limit for code
        } else if (analysisType === "fix_code") {
            prompt = `Fix the errors in the following ${language} code and return only the corrected code. Do not include any explanations or conversational text. Wrap the code in triple backticks. ${additionalPrompt ? `Consider this additional context: "${additionalPrompt}"` : ''}\n\n\`\`\`${language}\n${text}\n\`\`\``;
            payloadContents = [{ role: "user", parts: [{ text: prompt }] }];
            generationConfig = { temperature: 0.5, maxOutputTokens: 2000 }; // Increased token limit for code fixing
        } else if (analysisType === "generate_quiz") {
            // Prompt for quiz generation
            prompt = `Generate 10 multiple-choice questions for a language quiz in ${language} at the ${additionalPrompt} CEFR level. Each question should test grammar, vocabulary, or usage. Do NOT include any translation questions. For each question, provide the question text, exactly four options, and the correct answer. The correct answer must be one of the provided options. Ensure the options are distinct.`;
            payloadContents = [{ role: "user", parts: [{ text: prompt }] }];
            generationConfig = { temperature: 0.8, maxOutputTokens: 1500 }; // Increased token limit for quiz
            responseSchema = {
                type: "ARRAY",
                items: {
                    type: "OBJECT",
                    properties: {
                        "question": { "type": "STRING" },
                        "options": {
                            "type": "ARRAY",
                            "items": { "type": "STRING" },
                            "minItems": 4, // Ensure exactly 4 options
                            "maxItems": 4
                        },
                        "correct_answer": { "type": "STRING" }
                    },
                    "required": ["question", "options", "correct_answer"]
                }
            };
        } else {
            return "Invalid analysis type.";
        }

        const payload = {
            contents: payloadContents,
            generationConfig: generationConfig
        };

        // If a responseSchema is defined, add it to the payload
        if (responseSchema) {
            payload.generationConfig.responseMimeType = "application/json";
            payload.generationConfig.responseSchema = responseSchema;
        }

        try {
            const apiUrl = `${LLAMA_API_URL}?key=${LLAMA_API_KEY}`;
            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            const result = await response.json();

            if (result.candidates && result.candidates.length > 0 &&
                result.candidates[0].content && result.candidates[0].content.parts &&
                result.candidates[0].content.parts.length > 0) {
                // If structured output is expected, parse JSON
                if (responseSchema) {
                    try {
                        const jsonText = result.candidates[0].content.parts[0].text;
                        return JSON.parse(jsonText);
                    } catch (e) {
                        console.error("Failed to parse JSON from LLM response:", e);
                        return null; // Return null or throw error for parsing failure
                    }
                } else {
                    // Extract code from triple backticks if present for code generation/fixing
                    const rawText = result.candidates[0].content.parts[0].text;
                    const codeMatch = rawText.match(/```(?:\w+)?\n([\s\S]*?)\n```/);
                    return codeMatch ? codeMatch[1].trim() : rawText.trim();
                }
            } else {
                console.error("LLM response structure unexpected or empty candidates:", result); // Improved logging
                // Check for prompt feedback which might indicate safety issues or other blocking reasons
                if (result.promptFeedback && result.promptFeedback.blockReason) {
                    return `Error: Response blocked by safety filters. Reason: ${result.promptFeedback.blockReason}`;
                }
                if (result.candidates && result.candidates.length > 0 && result.candidates[0].finishReason) {
                    return `Error: LLM finished with reason: ${result.candidates[0].finishReason}. No content generated.`;
                }
                return `Error: No valid response content from LLM for ${analysisType}.`;
            }
        } catch (error) {
            console.error(`Error communicating with LLM service for ${analysisType}:`, error);
            return `Error: Could not get feedback for ${analysisType}.`;
        }
    };

    // Initial greeting when the component mounts
    useEffect(() => {
        speak("Hello! I am your language learning companion. Let's practice English!");
    }, []); // Empty dependency array means this runs once on mount

    // Effect to dynamically load html2pdf.js
    useEffect(() => {
        const scriptId = 'html2pdf-script';
        // Check if the script is already loaded
        if (document.getElementById(scriptId)) {
            setIsPdfLibLoaded(true);
            return;
        }

        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
        script.id = scriptId;
        script.onload = () => {
            setIsPdfLibLoaded(true);
            console.log('html2pdf.js loaded successfully.');
        };
        script.onerror = () => {
            console.error('Failed to load html2pdf.js.');
            setMessage('Failed to load PDF generation library. Please refresh the page.');
        };
        document.body.appendChild(script);

        return () => {
            // Clean up the script tag if the component unmounts
            if (document.getElementById(scriptId)) {
                document.body.removeChild(document.getElementById(scriptId));
            }
        };
    }, []); // Run once on component mount

    return (
        <div className="min-h-screen bg-gradient-to-br from-blue-100 via-purple-100 to-pink-100 p-4 font-inter text-gray-800 flex items-center justify-center">
            <div className="bg-white rounded-3xl shadow-2xl p-10 w-full max-w-7xl h-[90vh] flex flex-col lg:flex-row gap-10 border border-gray-100 relative">
                {/* Mode Selection Buttons */}
                <div className="absolute top-4 left-1/2 transform -translate-x-1/2 flex gap-4 z-10">
                    <button
                        onClick={() => setCurrentMode('language')}
                        className={`px-6 py-3 rounded-full font-bold text-lg shadow-lg transition-all duration-300 ${currentMode === 'language' ? 'bg-blue-600 text-white ring-4 ring-blue-300' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
                    >
                        Language Agent
                    </button>
                    <button
                        onClick={() => setCurrentMode('code')}
                        className={`px-6 py-3 rounded-full font-bold text-lg shadow-lg transition-all duration-300 ${currentMode === 'code' ? 'bg-green-600 text-white ring-4 ring-green-300' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
                    >
                        Code Generator
                    </button>
                    <button
                        onClick={() => setCurrentMode('quiz')}
                        className={`px-6 py-3 rounded-full font-bold text-lg shadow-lg transition-all duration-300 ${currentMode === 'quiz' ? 'bg-red-600 text-white ring-4 ring-red-300' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
                    >
                        Quiz Generator
                    </button>
                </div>

                {/* Left Section: Content based on mode */}
                {currentMode === 'language' && (
                    // Language Agent Mode - Conversation
                    <div className="flex-1 bg-white rounded-2xl p-7 shadow-xl border border-gray-200 flex flex-col">
                        <h2 className="text-2xl font-extrabold text-blue-800 mb-7 text-center flex items-center justify-center gap-2">
                            <svg className="w-4 h-4 text-indigo-600" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
                                <path fillRule="evenodd" d="M18 10c0 3.866-3.582 7-8 7a8.841 8.841 0 01-4.083-.98L2 17l1.336-3.111A8.933 8.933 0 012 10c0-3.866 3.582-7 8-7s8 3.134 8 7zM7 9a1 1 0 100-2 1 1 0 000 2zm7-1a1 1 0 11-2 0 1 1 0 012 0zm-7 4a1 1 0 100-2 1 1 0 000 2zm7-1a1 1 0 11-2 0 1 1 0 012 0z" clipRule="evenodd"></path></svg>
                            Conversation
                        </h2>
                        {/* Language Selection Dropdown */}
                        <div className="mb-4">
                            <label htmlFor="targetLanguage" className="block text-lg font-medium text-gray-700 mb-2">Learn Language:</label>
                            <select
                                id="targetLanguage"
                                value={targetLanguage}
                                onChange={(e) => {
                                    setTargetLanguage(e.target.value);
                                    setConversation([]); // Clear conversation when language changes
                                    setFeedback({ grammar: '', vocabulary: '', pronunciation: '' }); // Clear feedback
                                    setMessage(`Switched to ${supportedLanguages.find(lang => lang.code === e.target.value)?.name || 'English'}. Let's practice!`);
                                    speak(`Switched to ${supportedLanguages.find(lang => lang.code === e.target.value)?.name || 'English'}. Let's practice!`);
                                }}
                                className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
                            >
                                {supportedLanguages.map((lang) => (
                                    <option key={lang.code} value={lang.code}>
                                        {lang.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="flex-1 overflow-y-auto border border-gray-200 rounded-xl p-5 bg-gray-50 mb-6 shadow-inner custom-scrollbar">
                            {conversation.map((msg, index) => (
                                <div key={index} className={`mb-4 p-4 rounded-2xl max-w-[80%] text-base shadow-md ${msg.role === 'user' ? 'bg-blue-100 self-end ml-auto text-blue-900' : 'bg-purple-100 self-start mr-auto text-purple-900'}`}>
                                    <p className="font-semibold mb-1 text-gray-800">{msg.role === 'user' ? 'You' : (msg.role === 'model' ? 'Agent' : msg.role)}:</p>
                                    <p className="text-gray-700">{msg.text}</p>
                                </div>
                            ))}
                        </div>
                        <div className="flex flex-col items-center mt-5">
                            <button
                                onClick={startListening}
                                className={`flex items-center justify-center gap-3 px-10 py-5 rounded-full shadow-xl transform transition-all duration-300 ease-in-out
                                    ${isListening ? 'bg-gradient-to-r from-red-500 to-red-600 ring-4 ring-red-300 animate-pulse' : 'bg-gradient-to-r from-blue-600 to-purple-700 hover:from-blue-700 hover:to-purple-800 ring-4 ring-blue-400'}
                                    text-white font-bold text-xl focus:outline-none focus:ring-offset-2`}
                            >
                                {isListening ? (
                                    <>
                                        <svg className="w-6 h-6 animate-bounce" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><path fillRule="evenodd" d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 100 2h8a1 1 0 100-2h-3v-2.07z" clipRule="evenodd"></path></svg>
                                        Listening...
                                    </>
                                ) : (
                                    <>
                                        <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><path fillRule="evenodd" d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 100 2h8a1 1 0 100-2h-3v-2.07z" clipRule="evenodd"></path></svg>
                                        Start Speaking
                                    </>
                                )}
                            </button>
                            {isAgentSpeaking && (
                                <button
                                    onClick={stopSpeaking}
                                    className="mt-3 bg-gray-400 hover:bg-gray-500 text-white font-bold py-3 px-6 rounded-full shadow-md transform transition-all duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-gray-300"
                                >
                                    Stop Speaking
                                </button>
                            )}
                            <p className="mt-4 text-lg text-gray-700 font-medium">{message}</p>
                        </div>
                    </div>
                )}

                {currentMode === 'code' && (
                    // Code Generator Mode - Input and Output
                    <div className="flex-1 bg-white rounded-2xl p-7 shadow-xl border border-gray-200 flex flex-col">
                        <h2 className="text-2xl font-extrabold text-green-800 mb-7 text-center flex items-center justify-center gap-2">
                            <svg className="w-4 h-4 text-green-600" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><path fillRule="evenodd" d="M12.316 3.051A1 1 0 0113 2v2.586a1 1 0 01.293.707l.646.647a1 1 0 01.707.293H17l-2 2h-1.586a1 1 0 01-.707-.293l-.647-.646A1 1 0 0111 4.586V7a1 1 0 01-1 1h-2a1 1 0 01-1-1V4.586a1 1 0 01-.293-.707l-.646-.647A1 1 0 014.586 2H3l2-2h1.586a1 1 0 01.707.293l.647.646A1 1 0 019 4.586V7a1 1 0 011 1h2a1 1 0 011-1V4.586a1 1 0 01.293-.707l.646-.647A1 1 0 0115.414 2H17l-2-2h-1.586a1 1 0 01-.707.293l-.647.646A1 1 0 0112.316 3.051zM10 10a1 1 0 01-1 1H7a1 1 0 01-1-1v-2a1 1 0 011-1h2a1 1 0 011 1v2z" clipRule="evenodd"></path></svg>
                            Code Generator
                        </h2>
                        {/* Sub-mode selection for Code Generator */}
                        <div className="flex justify-center gap-4 mb-6">
                            <button
                                onClick={() => setCodeSubMode('generate')}
                                className={`px-4 py-2 rounded-full font-semibold transition-all duration-200 ${codeSubMode === 'generate' ? 'bg-green-500 text-white shadow-md' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
                            >
                                Generate New Code
                            </button>
                            <button
                                onClick={() => setCodeSubMode('fix')}
                                className={`px-4 py-2 rounded-full font-semibold transition-all duration-200 ${codeSubMode === 'fix' ? 'bg-green-500 text-white shadow-md' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
                            >
                                Fix Existing Code
                            </button>
                        </div>

                        <div className="flex flex-col gap-4 mb-6">
                            <label htmlFor="codeLanguage" className="block text-lg font-medium text-gray-700">Select Language:</label>
                            <select
                                id="codeLanguage"
                                value={codeLanguage}
                                onChange={(e) => setCodeLanguage(e.target.value)}
                                className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-400"
                            >
                                <option value="python">Python</option>
                                <option value="javascript">JavaScript</option>
                                <option value="html">HTML</option>
                                <option value="css">CSS</option>
                                <option value="java">Java</option>
                                <option value="c++">C++</option>
                                <option value="swift">Swift</option>
                                <option value="react">React</option>
                            </select>

                            {codeSubMode === 'generate' ? (
                                <textarea
                                    className="w-full p-3 border border-gray-300 rounded-lg h-32 resize-y focus:outline-none focus:ring-2 focus:ring-green-400 font-mono"
                                    placeholder="Describe the code you want to generate (e.g., 'A Python function to reverse a string', 'An HTML form with name and email fields')..."
                                    value={codePrompt}
                                    onChange={(e) => setCodePrompt(e.target.value)}
                                ></textarea>
                            ) : (
                                <>
                                    <textarea
                                        className="w-full p-3 border border-gray-300 rounded-lg h-32 resize-y focus:outline-none focus:ring-2 focus:ring-green-400 font-mono"
                                        placeholder="Paste the code you want to fix here..."
                                        value={codeToFix}
                                        onChange={(e) => setCodeToFix(e.target.value)}
                                    ></textarea>
                                    <textarea
                                        className="w-full p-3 border border-gray-300 rounded-lg h-20 resize-y focus:outline-none focus:ring-2 focus:ring-green-400 font-mono"
                                        placeholder="Optionally, describe the issue or what you want to fix (e.g., 'Fix syntax errors', 'Make this function more efficient')..."
                                        value={codePrompt} // Reusing codePrompt for fixing instructions
                                        onChange={(e) => setCodePrompt(e.target.value)}
                                    ></textarea>
                                </>
                            )}
                            
                            <button
                                onClick={() => {
                                    if (codeSubMode === 'generate') {
                                        handleCodeGenerationRequest(codePrompt);
                                    } else {
                                        handleCodeFixRequest(codePrompt, codeToFix);
                                    }
                                }}
                                className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-4 rounded-lg shadow-md transition-colors duration-200"
                            >
                                {codeSubMode === 'generate' ? 'Generate Code' : 'Fix Code'}
                            </button>
                        </div>

                        {generatedCode && (
                            <div className="flex-1 bg-gray-800 text-white rounded-xl p-5 shadow-inner overflow-auto custom-scrollbar font-mono text-sm relative">
                                <pre className="whitespace-pre-wrap break-words">
                                    <code>{generatedCode}</code>
                                </pre>
                                <div className="absolute top-3 right-3 flex gap-2">
                                    <button
                                        onClick={copyCodeToClipboard}
                                        className="bg-gray-600 hover:bg-gray-700 text-white p-2 rounded-md text-xs shadow-md"
                                        title="Copy to Clipboard"
                                    >
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 5H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-2M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h-2M15 7H9m1.5 4.5V17m0 0l-3-3m3 3l3-3"></path></svg>
                                    </button>
                                    <button
                                        onClick={downloadCodeFile}
                                        className="bg-gray-600 hover:bg-gray-700 text-white p-2 rounded-md text-xs shadow-md"
                                        title="Download File"
                                    >
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {currentMode === 'quiz' && (
                    // Quiz Generator Mode - Input and Output
                    <div className="flex-1 bg-white rounded-2xl p-7 shadow-xl border border-gray-200 flex flex-col">
                        <h2 className="text-2xl font-extrabold text-red-800 mb-7 text-center flex items-center justify-center gap-2">
                            <svg className="w-4 h-4 text-red-600" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><path fillRule="evenodd" d="M6 2a2 2 0 00-2 2v12a2 2 0 002 2h8a2 2 0 002-2V7.414A2 2 0 0015.414 6L12 2.586A2 2 0 0010.586 2H6zm5 6a1 1 0 10-2 0v2H7a1 1 0 100 2h2v2a1 1 0 102 0v-2h2a1 1 0 100-2h-2V8z" clipRule="evenodd"></path></svg>
                            Quiz Generator
                        </h2>
                        <div className="flex flex-col gap-4 mb-6">
                            {/* Language Selection Dropdown (reused from language mode) */}
                            <label htmlFor="quizTargetLanguage" className="block text-lg font-medium text-gray-700">Quiz Language:</label>
                            <select
                                id="quizTargetLanguage"
                                value={targetLanguage}
                                onChange={(e) => setTargetLanguage(e.target.value)}
                                className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-400"
                            >
                                {supportedLanguages.map((lang) => (
                                    <option key={lang.code} value={lang.code}>
                                        {lang.name}
                                    </option>
                                ))}
                            </select>

                            {/* CEFR Difficulty Selection */}
                            <label htmlFor="quizDifficulty" className="block text-lg font-medium text-gray-700">Difficulty (CEFR Level):</label>
                            <select
                                id="quizDifficulty"
                                value={quizDifficulty}
                                onChange={(e) => setQuizDifficulty(e.target.value)}
                                className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-400"
                            >
                                <option value="A1">A1 (Beginner)</option>
                                <option value="A2">A2 (Elementary)</option>
                                <option value="B1">B1 (Intermediate)</option>
                                <option value="B2">B2 (Upper-Intermediate)</option>
                                <option value="C1">C1 (Advanced)</option>
                                <option value="C2">C2 (Proficiency)</option>
                            </select>

                            <button
                                onClick={handleGenerateQuiz}
                                className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-4 rounded-lg shadow-md transition-colors duration-200"
                                disabled={isLoadingQuiz}
                            >
                                {isLoadingQuiz ? 'Generating Quiz...' : 'Generate 10 Questions'}
                            </button>
                        </div>

                        {isLoadingQuiz && (
                            <div className="text-center text-red-600 font-semibold text-lg my-4">
                                Generating your quiz, please wait...
                            </div>
                        )}

                        {quizQuestions.length > 0 && (
                            <div ref={quizContentRef} className="flex-1 bg-gray-50 text-gray-800 rounded-xl p-5 shadow-inner overflow-auto custom-scrollbar relative">
                                <h3 className="text-xl font-bold text-red-700 mb-4 border-b pb-3 border-red-300">
                                    {`Quiz: ${supportedLanguages.find(lang => lang.code === targetLanguage)?.name} - ${quizDifficulty} Level`}
                                </h3>
                                {quizQuestions.map((q, qIndex) => (
                                    <div key={q.id} className="mb-6 p-4 border border-gray-200 rounded-lg bg-white shadow-sm">
                                        <p className="font-semibold text-lg mb-3">{`${qIndex + 1}. ${q.question}`}</p>
                                        <div className="flex flex-col gap-2">
                                            {q.options.map((option, oIndex) => (
                                                <label key={oIndex} className="inline-flex items-center text-base cursor-pointer">
                                                    <input
                                                        type="radio"
                                                        name={`question-${q.id}`}
                                                        value={option}
                                                        checked={userAnswers[q.id] === option}
                                                        onChange={() => handleQuizAnswerChange(q.id, option)}
                                                        className="form-radio h-5 w-5 text-red-600"
                                                        disabled={showQuizResults} // Disable inputs after submission
                                                    />
                                                    <span className="ml-2 text-gray-700">{option}</span>
                                                    {showQuizResults && (
                                                        <span className="ml-3 text-sm font-medium">
                                                            {option === q.correct_answer && (
                                                                <span className="text-green-600">&#10003; Correct</span> // Checkmark
                                                            )}
                                                            {userAnswers[q.id] === option && userAnswers[q.id] !== q.correct_answer && (
                                                                <span className="text-red-600">&#10007; Your Answer</span> // Cross mark
                                                            )}
                                                        </span>
                                                    )}
                                                </label>
                                            ))}
                                        </div>
                                        {showQuizResults && userAnswers[q.id] !== q.correct_answer && (
                                            <p className="mt-2 text-sm text-green-700 font-medium">
                                                Correct Answer: {q.correct_answer}
                                            </p>
                                        )}
                                    </div>
                                ))}
                                {quizQuestions.length > 0 && !showQuizResults && (
                                    <button
                                        onClick={handleSubmitQuiz}
                                        className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-lg shadow-md transition-colors duration-200 mt-4"
                                    >
                                        Submit Quiz
                                    </button>
                                )}
                                {showQuizResults && (
                                    <div className="mt-6 p-4 bg-blue-100 border border-blue-300 rounded-lg text-center shadow-md">
                                        <h3 className="text-xl font-bold text-blue-800">Your Score: {quizScore}/{quizQuestions.length}</h3>
                                        <button
                                            onClick={() => {
                                                setQuizQuestions([]); // Reset quiz
                                                setQuizScore(null);
                                                setShowQuizResults(false);
                                                setUserAnswers({});
                                                setMessage('Quiz reset. Generate a new one!');
                                            }}
                                            className="mt-4 bg-gray-500 hover:bg-gray-600 text-white font-bold py-2 px-5 rounded-lg shadow-md transition-colors duration-200"
                                        >
                                            Try Another Quiz
                                        </button>
                                    </div>
                                )}
                                {quizQuestions.length > 0 && (
                                    <div className="mt-6 flex justify-center">
                                        <button
                                            onClick={downloadQuizAsPdf}
                                            className="bg-purple-600 hover:bg-purple-700 text-white font-bold py-3 px-6 rounded-lg shadow-md transition-colors duration-200 flex items-center gap-2"
                                            disabled={!isPdfLibLoaded} // Disable button until library is loaded
                                        >
                                            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><path fillRule="evenodd" d="M5 4a2 2 0 00-2 2v6a2 2 0 002 2h10a2 2 0 002-2V6a2 2 0 00-2-2H5zm0 10h10V6H5v8zm5-5a1 1 0 011-1h2a1 1 0 110 2h-2a1 1 0 01-1-1z" clipRule="evenodd"></path></svg>
                                            Download Quiz as PDF
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {/* Right Section: Feedback (always visible in Language Mode, hidden in Code Mode and Quiz Mode) */}
                {currentMode === 'language' && (
                    <div className="flex-1 bg-white rounded-2xl p-7 shadow-xl border border-gray-200 flex flex-col">
                        <h2 className="text-2xl font-extrabold text-purple-800 mb-7 text-center flex items-center justify-center gap-2">
                            <svg className="w-4 h-4 text-purple-600" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><path d="M17.414 2.586a2 2 0 00-2.828 0L7 10.172V13h2.828l7.586-7.586a2 2 0 000-2.828z" /><path fillRule="evenodd" d="M2 6a2 2 0 012-2h4a1 1 0 010 2H4v10h10v-4a1 1 0 112 0v4a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" clipRule="evenodd"></path></svg>
                            Feedback
                        </h2>
                        <div className="flex-1 overflow-y-auto border border-purple-200 rounded-xl p-5 bg-gray-50 shadow-inner custom-scrollbar">
                            <h3 className="text-xl font-bold text-purple-700 mb-4 border-b pb-3 border-purple-300">Grammar Feedback:</h3>
                            <p className="mb-6 text-gray-800 leading-normal" dangerouslySetInnerHTML={formatFeedbackText(feedback.grammar)}></p>

                            <h3 className="text-xl font-bold text-purple-700 mb-4 border-b pb-3 border-purple-300">Vocabulary Feedback:</h3>
                            <p className="mb-6 text-gray-800 leading-normal" dangerouslySetInnerHTML={formatFeedbackText(feedback.vocabulary)}></p>

                            <h3 className="text-xl font-bold text-purple-700 mb-4 border-b pb-3 border-purple-300">Pronunciation Feedback:</h3>
                            <p className="mb-6 text-gray-800 leading-normal" dangerouslySetInnerHTML={formatFeedbackText(feedback.pronunciation)}></p>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default App;
