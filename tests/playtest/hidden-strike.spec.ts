import { expect, test } from '@playwright/test';
import { button, continueFlight, evidence, piece, resetAfterLoss, resolve, start, step, survey } from './board';

test('same-site and changed-site retries look identical before the next upload', async ({page,context}) => {
  test.setTimeout(65_000);
  const other = await context.newPage();
  const boards = [page,other];
  await Promise.all(boards.map(async (board,retrySeed) => {
    await start(board,0,retrySeed);
    await survey(board,'barnard-b',false);
    await resolve(board);
    await expect(button(board,'Tick 2: Interceptor Mk 1 destroyed at Barnard b')).toBeVisible();
    await continueFlight(board);
    await expect(button(board,'Tick 6: Upload at Earth')).toBeVisible();
    await continueFlight(board);
    await expect(button(board,'Tick 13: Destroyer Mk 1 destroyed at Barnard b')).toBeVisible();
    await continueFlight(board);
    await expect(button(board,'Earth lost')).toBeVisible({timeout:10_000});
    await resetAfterLoss(board);
    await expect(board.getByText('Last cycle: yard sighted at Barnard b, map 4',{exact:true})).toBeVisible();
    await expect(evidence(board)).toContainText('No events finalized in this run.');
    await survey(board,'barnard-b');
    await step(board,4);
    await piece(board,'recon').press('Enter');
    await expect(board.getByRole('img',{name:/Locked Shipyard|Last known Shipyard/})).toHaveCount(0);
  }));
  for (const name of ['Finalized events log','Scanner Mk 1 orders','Timeline','Star map']) {
    const snapshot = (board: typeof page) => (name === 'Star map' ? board.getByRole('group',{name})
      : board.getByRole('region',{name,exact:true})).ariaSnapshot();
    expect(await snapshot(page)).toBe(await snapshot(other));
  }
  await Promise.all(boards.map(async (board,index) => {
    await resolve(board);
    await expect(button(board,'Tick 2: Interceptor Mk 1 destroyed at Barnard b')).toBeVisible();
    await continueFlight(board);
    await expect(button(board,'Tick 6: Upload at Earth')).toBeVisible();
    await button(board,'Tick 6: Upload at Earth').click();
    await expect(button(board,'Sample at Barnard b, map 4')).toBeVisible();
    await expect(board.locator('.ge-fact-detail')).toContainText(index === 0 ? 'Shipyard' : 'No contacts');
    await expect(board.getByRole('img',{name:/Shipyard at Ross 128 b/})).toHaveCount(0);
  }));
});
