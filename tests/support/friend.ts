/**
 * A friend on Home, with the markup that Roblox's own script made on 25 December
 * 2026. Nothing in it says which menu belongs to it: that one is at the end of
 * the page, and only its label has the same name.
 */
export const friendTile = (id: number, name: string, face = ''): string =>
  `<div class="friends-carousel-tile"><div><button type="button" class="options-dropdown" id="friend-tile-button"><div class="flex flex-col gap-xsmall hover:underline"><div class="avatar avatar-card-fullbody" data-testid="avatar-card-container"><a href="https://www.roblox.com/users/${id}/profile" class="avatar-card-link" data-testid="avatar-card-link"><span class="thumbnail-2d-container avatar-card-image"><img src="${face}" alt=""></span></a></div><a href="https://www.roblox.com/users/${id}/profile" data-testid="friends-carousel-tile-labels" class="flex flex-col items-center gap-xxsmall max-width-2400 text-no-wrap"><div class="width-full flex justify-center items-center gap-xxsmall text-title-small"><span class="text-truncate-end">${name}</span></div></a></div></button></div></div>`;

/** The menu that comes when the pointer does. `inside` is what it has for a friend who is playing. */
export const friendMenu = (name: string, inside = ''): string =>
  `<div data-radix-popper-content-wrapper><div role="dialog" id="radix-:r1:" data-state="open" aria-label="${name}" class="foundation-web-portal-zindex"><div style="width:240px"><div class="friend-tile-dropdown">${inside}<ul><li><button type="button" class="friend-tile-dropdown-button"><span class="icon-chat-gray"></span> Chat</button></li></ul></div></div></div></div>`;
