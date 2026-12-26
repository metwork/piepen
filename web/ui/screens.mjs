// What fills the screen: the pages of the app or the sign-in in front of them. Both need nearly every
// other module. Those reach them through this one, so that no module leads back to itself.
let screens
export const useScreens = (functions) => (screens = functions)
export const render = (motion) => screens.render(motion)
export const showLogin = () => screens.showLogin()
