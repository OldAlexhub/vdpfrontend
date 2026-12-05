// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';

// Tests select their own fake API configuration; local deployment settings
// must never redirect fixtures to the real backend.
delete process.env.REACT_APP_API_URL;
delete process.env.REACT_APP_API_BASE_URL;
